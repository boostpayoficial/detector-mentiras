import {
  AutoModelForAudioClassification,
  AutoFeatureExtractor,
  env,
} from '@huggingface/transformers';

// Configure Transformers.js for safe browser-only WASM/ONNX execution
env.allowLocalModels = false;
env.useBrowserCache = true;

export const SER_MODEL_ID = 'onnx-community/wav2vec2-emotion-recognition-ONNX';

const LABEL_MAP = {
  calm: { label: 'Calmo / Neutro', short: 'Calmo' },
  happy: { label: 'Feliz / Positivo', short: 'Positivo' },
  surprised: { label: 'Surpreso', short: 'Surpreso' },
  angry: { label: 'Raiva / Tenso', short: 'Tenso' },
  disgust: { label: 'Desconforto / Chateado', short: 'Chateado' },
  fearful: { label: 'Ansioso / Receio', short: 'Ansioso' },
  sad: { label: 'Abatido / Cansado', short: 'Cansado' },
};

const TARGET_SAMPLE_RATE = 16000;
const MAX_ANALYSIS_SEC = 60;
const WINDOW_SEC = 6;
const HOP_SEC = 4;

let bundlePromise = null;
let loadedReady = false;

export function isEmotionModelLoaded() {
  return loadedReady;
}

/**
 * Checks whether the ONNX model weights are already stored in the browser Cache API.
 */
export async function isEmotionModelCached() {
  if (loadedReady) return true;
  if (typeof caches === 'undefined') return false;
  try {
    const cacheNames = await caches.keys();
    for (const name of cacheNames) {
      if (!name.toLowerCase().includes('transformers')) continue;
      const cache = await caches.open(name);
      const keys = await cache.keys();
      const hasModel = keys.some(
        (req) =>
          req.url.includes('wav2vec2-emotion-recognition-ONNX') &&
          req.url.includes('.onnx'),
      );
      if (hasModel) return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Lazily initializes the 7-emotion Wav2Vec2 SER model using AutoFeatureExtractor +
 * AutoModelForAudioClassification (no tokenizer.json needed).
 */
export async function loadEmotionModel(onProgress) {
  if (bundlePromise) {
    return bundlePromise;
  }

  bundlePromise = (async () => {
    const progressCallback = (info) => {
      if (!onProgress) return;
      if (info?.status === 'progress' && typeof info.progress === 'number') {
        onProgress({
          stage: 'downloading',
          progress: Math.round(info.progress),
          file: info.file || '',
          text: `Baixando modelo neural... ${Math.round(info.progress)}%`,
        });
      } else if (info?.status === 'initiate') {
        onProgress({
          stage: 'downloading',
          progress: 5,
          file: info.file || '',
          text: 'Preparando rede neural de emoção (7 classes)...',
        });
      } else if (info?.status === 'ready') {
        onProgress({
          stage: 'ready',
          progress: 100,
          text: 'Rede neural SER pronta!',
        });
      }
    };

    const extractor = await AutoFeatureExtractor.from_pretrained(SER_MODEL_ID, {
      progress_callback: progressCallback,
    });

    const dtypes = ['fp16', 'q4', 'fp32'];
    let lastError = null;
    for (const dtype of dtypes) {
      try {
        const model = await AutoModelForAudioClassification.from_pretrained(SER_MODEL_ID, {
          dtype,
          progress_callback: progressCallback,
        });
        loadedReady = true;
        return { extractor, model, id2label: model.config?.id2label || {} };
      } catch (err) {
        lastError = err;
        console.warn(`[SER] Falha com dtype ${dtype}:`, err?.message);
      }
    }

    bundlePromise = null;
    loadedReady = false;
    throw lastError || new Error('Não foi possível carregar o modelo neural SER.');
  })();

  return bundlePromise;
}

function softmax(arr) {
  const max = Math.max(...arr);
  const exps = arr.map((x) => Math.exp(x - max));
  const sum = exps.reduce((a, b) => a + b, 0);
  return exps.map((e) => e / sum);
}

function linearResample16k(samples, sourceSampleRate) {
  const ratio = sourceSampleRate / TARGET_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.floor(samples.length / ratio));
  const output = new Float32Array(outputLength);
  for (let i = 0; i < outputLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = samples[idx] ?? 0;
    const b = samples[Math.min(idx + 1, samples.length - 1)] ?? a;
    output[i] = a + (b - a) * frac;
  }
  return output;
}

export async function resampleAndFilterTo16k(samples, sourceSampleRate) {
  const maxInputSamples = Math.min(samples.length, Math.floor(sourceSampleRate * MAX_ANALYSIS_SEC));
  const sliced = samples.length > maxInputSamples
    ? samples.subarray(0, maxInputSamples)
    : samples;

  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) {
    return linearResample16k(sliced, sourceSampleRate);
  }

  try {
    const targetLength = Math.max(1, Math.ceil((sliced.length * TARGET_SAMPLE_RATE) / sourceSampleRate));
    const offlineCtx = new OfflineCtx(1, targetLength, TARGET_SAMPLE_RATE);

    const buffer = offlineCtx.createBuffer(1, sliced.length, sourceSampleRate);
    buffer.copyToChannel(sliced, 0);

    const source = offlineCtx.createBufferSource();
    source.buffer = buffer;

    // Human-voice bandpass: removes <85 Hz wind/rumble and >4200 Hz static hiss
    const hpFilter = offlineCtx.createBiquadFilter();
    hpFilter.type = 'highpass';
    hpFilter.frequency.value = 85;
    hpFilter.Q.value = 0.7;

    const lpFilter = offlineCtx.createBiquadFilter();
    lpFilter.type = 'lowpass';
    lpFilter.frequency.value = 4200;
    lpFilter.Q.value = 0.7;

    source.connect(hpFilter);
    hpFilter.connect(lpFilter);
    lpFilter.connect(offlineCtx.destination);
    source.start(0);

    const rendered = await offlineCtx.startRendering();
    return applyAdaptiveNoiseGate(rendered.getChannelData(0), TARGET_SAMPLE_RATE);
  } catch (err) {
    console.warn('[SER] OfflineAudioContext fallback para resample linear:', err?.message);
    return applyAdaptiveNoiseGate(linearResample16k(sliced, sourceSampleRate), TARGET_SAMPLE_RATE);
  }
}

/**
 * Lightweight adaptive noise gate: estimates the quietest 15% blocks as the
 * background noise floor and smoothly attenuates non-speech hiss between words.
 */
function applyAdaptiveNoiseGate(samples, sampleRate) {
  const blockSize = Math.floor(sampleRate * 0.04); // 40ms frames
  if (samples.length < blockSize * 6) return samples;

  const blockRms = [];
  for (let i = 0; i + blockSize <= samples.length; i += blockSize) {
    let sum = 0;
    for (let j = i; j < i + blockSize; j++) {
      sum += samples[j] * samples[j];
    }
    blockRms.push(Math.sqrt(sum / blockSize));
  }

  const sorted = [...blockRms].sort((a, b) => a - b);
  const noiseFloor = sorted[Math.floor(sorted.length * 0.15)] || 0.002;
  const gateThreshold = Math.max(0.006, noiseFloor * 1.9);

  const out = new Float32Array(samples.length);
  out.set(samples);

  for (let b = 0; b < blockRms.length; b++) {
    const rms = blockRms[b];
    if (rms < gateThreshold) {
      // Soft attenuation (not hard zero) to avoid unnatural digital clicks
      const ratio = rms / Math.max(0.0001, gateThreshold);
      const gain = Math.max(0.12, ratio * ratio);
      const start = b * blockSize;
      const end = Math.min(out.length, start + blockSize);
      for (let i = start; i < end; i++) {
        out[i] *= gain;
      }
    }
  }
  return out;
}

function trimSilence(samples, sampleRate) {
  const blockSize = Math.floor(sampleRate * 0.05);
  if (samples.length < blockSize * 4) {
    return { audio: samples, offsetSec: 0 };
  }

  const blockRms = [];
  for (let i = 0; i + blockSize <= samples.length; i += blockSize) {
    let sum = 0;
    for (let j = i; j < i + blockSize; j++) {
      sum += samples[j] * samples[j];
    }
    blockRms.push(Math.sqrt(sum / blockSize));
  }

  const peakRms = Math.max(...blockRms, 0.0001);
  const threshold = Math.max(0.008, peakRms * 0.12);

  const firstActive = blockRms.findIndex((r) => r >= threshold);
  if (firstActive === -1) {
    return { audio: samples, offsetSec: 0 };
  }

  let lastActive = blockRms.length - 1;
  while (lastActive > firstActive && blockRms[lastActive] < threshold) {
    lastActive--;
  }

  const padBlocks = 2;
  const startIdx = Math.max(0, (firstActive - padBlocks) * blockSize);
  const endIdx = Math.min(samples.length, (lastActive + 1 + padBlocks) * blockSize);

  return {
    audio: samples.subarray(startIdx, endIdx),
    offsetSec: startIdx / sampleRate,
  };
}

function normalizeAudio(samples) {
  let sumSq = 0;
  let peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = samples[i];
    sumSq += v * v;
    const abs = Math.abs(v);
    if (abs > peak) peak = abs;
  }

  if (peak < 0.0005) return samples;

  const rms = Math.sqrt(sumSq / samples.length);
  const targetRms = 0.085;
  let gain = rms > 0.001 ? targetRms / rms : 1;
  gain = Math.min(gain, 0.92 / peak, 12);

  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = Math.max(-0.98, Math.min(0.98, samples[i] * gain));
  }
  return out;
}

function computeRms(arr) {
  if (!arr.length) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
  return Math.sqrt(sum / arr.length);
}

function buildSlidingWindows(audio16k, offsetSec = 0) {
  const windowSamples = WINDOW_SEC * TARGET_SAMPLE_RATE;
  const hopSamples = HOP_SEC * TARGET_SAMPLE_RATE;

  if (audio16k.length <= windowSamples + TARGET_SAMPLE_RATE) {
    return [{
      startSec: Number(offsetSec.toFixed(1)),
      endSec: Number((offsetSec + audio16k.length / TARGET_SAMPLE_RATE).toFixed(1)),
      samples: audio16k,
      rms: computeRms(audio16k),
    }];
  }

  const windows = [];
  for (let start = 0; start < audio16k.length; start += hopSamples) {
    const end = Math.min(audio16k.length, start + windowSamples);
    const slice = audio16k.subarray(start, end);
    if (slice.length < TARGET_SAMPLE_RATE * 1.2 && windows.length > 0) break;

    windows.push({
      startSec: Number((offsetSec + start / TARGET_SAMPLE_RATE).toFixed(1)),
      endSec: Number((offsetSec + end / TARGET_SAMPLE_RATE).toFixed(1)),
      samples: slice,
      rms: computeRms(slice),
    });

    if (end >= audio16k.length) break;
  }

  return windows;
}

/**
 * Calibrated emotional stress score (0–100) from the 7 classes.
 * Moderates DISGUST and keeps SAD very low so casual/tired PT-BR speech
 * does not falsely spike deception probability.
 */
function computeEmotionalStress(scores) {
  const angry = scores.angry || 0;
  const disgust = scores.disgust || 0;
  const fearful = scores.fearful || 0;
  const surprised = scores.surprised || 0;
  const sad = scores.sad || 0;
  return Math.max(
    4,
    Math.min(
      96,
      angry * 0.95 + disgust * 0.38 + fearful * 0.36 + surprised * 0.18 + sad * 0.08,
    ),
  );
}

export async function classifyEmotionFromPcm(samples, sampleRate, onProgress) {
  const { extractor, model, id2label } = await loadEmotionModel(onProgress);

  if (onProgress) {
    onProgress({
      stage: 'preprocessing',
      progress: 100,
      text: 'Filtrando ruído e normalizando áudio (16 kHz)...',
    });
  }

  const filtered16k = await resampleAndFilterTo16k(samples, sampleRate);
  const { audio: trimmed, offsetSec } = trimSilence(filtered16k, TARGET_SAMPLE_RATE);
  const normalized = normalizeAudio(trimmed);
  const windows = buildSlidingWindows(normalized, offsetSec);

  const weightedSums = {
    angry: 0,
    calm: 0,
    disgust: 0,
    fearful: 0,
    happy: 0,
    sad: 0,
    surprised: 0,
  };
  let totalWeight = 0;
  const windowReports = [];

  for (let i = 0; i < windows.length; i++) {
    const win = windows[i];
    if (onProgress) {
      onProgress({
        stage: 'inferring',
        progress: Math.round(((i + 0.5) / windows.length) * 100),
        text: windows.length > 1
          ? `Analisando trecho ${i + 1} de ${windows.length} (${win.startSec.toFixed(0)}s–${win.endSec.toFixed(0)}s)...`
          : 'Executando rede neural Wav2Vec2 (7 emoções)...',
      });
    }

    const inputs = await extractor(win.samples, { sampling_rate: TARGET_SAMPLE_RATE });
    const output = await model(inputs);
    const probs = softmax(Array.from(output.logits.data));

    const scores = {
      angry: 0,
      calm: 0,
      disgust: 0,
      fearful: 0,
      happy: 0,
      sad: 0,
      surprised: 0,
    };
    let winTopKey = 'calm';
    let winTopVal = -1;

    for (let idx = 0; idx < probs.length; idx++) {
      const key = String(id2label[idx] || idx).toLowerCase().trim();
      const val = probs[idx];
      if (key in scores) {
        scores[key] = val;
        if (val > winTopVal) {
          winTopVal = val;
          winTopKey = key;
        }
      }
    }

    const durationWeight = Math.max(0.5, win.endSec - win.startSec);
    const weight = durationWeight * Math.max(0.05, win.rms);
    totalWeight += weight;

    for (const k of Object.keys(weightedSums)) {
      weightedSums[k] += scores[k] * weight;
    }

    const winPctScores = {};
    for (const k of Object.keys(scores)) winPctScores[k] = scores[k] * 100;

    windowReports.push({
      startSec: win.startSec,
      endSec: win.endSec,
      midSec: Number(((win.startSec + win.endSec) / 2).toFixed(1)),
      dominantKey: winTopKey,
      dominantLabel: LABEL_MAP[winTopKey]?.label || winTopKey,
      confidence: Math.round(winTopVal * 100),
      stress: Math.round(computeEmotionalStress(winPctScores)),
    });
  }

  if (totalWeight <= 0 || windowReports.length === 0) {
    throw new Error('O modelo neural não conseguiu classificar nenhum trecho do áudio.');
  }

  const rawScores = {};
  const emotions = Object.keys(weightedSums)
    .map((key) => {
      const pct = Math.round((weightedSums[key] / totalWeight) * 100);
      rawScores[key] = pct;
      return {
        key,
        label: LABEL_MAP[key]?.label || key,
        score: pct,
      };
    })
    .sort((a, b) => b.score - a.score);

  const dominant = emotions[0] || { key: 'calm', label: 'Calmo / Neutro', score: 0 };

  return {
    model: SER_MODEL_ID,
    dominantKey: dominant.key,
    dominantLabel: dominant.label,
    confidence: dominant.score,
    emotions: emotions.slice(0, 4),
    allEmotions: emotions,
    rawScores,
    windows: windowReports,
  };
}

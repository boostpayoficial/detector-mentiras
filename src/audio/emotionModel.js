import { pipeline, env } from '@huggingface/transformers';

// Configure Transformers.js for safe browser-only WASM/ONNX execution
env.allowLocalModels = false;
env.useBrowserCache = true;

export const SER_MODEL_ID = 'onnx-community/wav2vec2-base-Speech_Emotion_Recognition-ONNX';

const LABEL_MAP = {
  neutral: { label: 'Neutro / Calmo', short: 'Neutro' },
  happy: { label: 'Feliz / Positivo', short: 'Positivo' },
  angry: { label: 'Raiva / Tenso', short: 'Tenso' },
  disgust: { label: 'Desconforto / Defensivo', short: 'Defensivo' },
  fear: { label: 'Ansioso / Receio', short: 'Ansioso' },
  sad: { label: 'Abatido / Triste', short: 'Triste' },
};

const TARGET_SAMPLE_RATE = 16000;
const MAX_ANALYSIS_SEC = 60; // Cap total processed span for mobile safety
const WINDOW_SEC = 6;        // Optimal utterance window for Wav2Vec2 SER
const HOP_SEC = 4;           // 2-second overlap for smooth emotional tracking

let classifierPromise = null;
let loadedReady = false;

export function isEmotionModelLoaded() {
  return loadedReady;
}

/**
 * Checks whether the quantized ONNX model weights are already stored
 * in the browser's Cache API (Transformers.js browser cache).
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
          req.url.includes('wav2vec2-base-Speech_Emotion_Recognition-ONNX') &&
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
 * Lazily initializes the quantized 6-emotion Wav2Vec2 Speech Emotion Recognition pipeline.
 * Runs 100% locally in the browser via ONNX Runtime Web.
 */
export async function loadEmotionModel(onProgress) {
  if (classifierPromise) {
    return classifierPromise;
  }

  classifierPromise = (async () => {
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
          text: 'Preparando rede neural de emoção (6 classes)...',
        });
      } else if (info?.status === 'ready') {
        onProgress({
          stage: 'ready',
          progress: 100,
          text: 'Rede neural SER pronta!',
        });
      }
    };

    try {
      const pipe = await pipeline('audio-classification', SER_MODEL_ID, {
        dtype: 'q8',
        progress_callback: progressCallback,
      });
      loadedReady = true;
      return pipe;
    } catch (err) {
      console.warn('[SER] Falha com dtype q8, tentando q4:', err?.message);
      try {
        const pipe = await pipeline('audio-classification', SER_MODEL_ID, {
          dtype: 'q4',
          progress_callback: progressCallback,
        });
        loadedReady = true;
        return pipe;
      } catch (err2) {
        console.warn('[SER] Falha com dtype q4, tentando fp16:', err2?.message);
        try {
          const pipe = await pipeline('audio-classification', SER_MODEL_ID, {
            dtype: 'fp16',
            progress_callback: progressCallback,
          });
          loadedReady = true;
          return pipe;
        } catch (err3) {
          classifierPromise = null;
          loadedReady = false;
          throw err3;
        }
      }
    }
  })();

  return classifierPromise;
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

    // Gentle high-pass filter removes <80 Hz rumble/wind noise
    const hpFilter = offlineCtx.createBiquadFilter();
    hpFilter.type = 'highpass';
    hpFilter.frequency.value = 80;
    hpFilter.Q.value = 0.7;

    source.connect(hpFilter);
    hpFilter.connect(offlineCtx.destination);
    source.start(0);

    const rendered = await offlineCtx.startRendering();
    return rendered.getChannelData(0);
  } catch (err) {
    console.warn('[SER] OfflineAudioContext fallback para resample linear:', err?.message);
    return linearResample16k(sliced, sourceSampleRate);
  }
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
 * Calibrated emotional stress score (0–100) from the 6 classes.
 * Intentionally lowers the weight of SAD so calm/tired/compressed PT-BR speech
 * does not falsely spike deception/stress percentages.
 */
function computeEmotionalStress(scores) {
  const angry = scores.angry || 0;
  const disgust = scores.disgust || 0;
  const fear = scores.fear || 0;
  const sad = scores.sad || 0;
  return Math.max(
    4,
    Math.min(
      96,
      angry * 0.95 + disgust * 0.72 + fear * 0.34 + sad * 0.08,
    ),
  );
}

export async function classifyEmotionFromPcm(samples, sampleRate, onProgress) {
  const classifier = await loadEmotionModel(onProgress);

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

  const weightedSums = { neutral: 0, happy: 0, angry: 0, disgust: 0, fear: 0, sad: 0 };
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
          : 'Executando rede neural Wav2Vec2 (6 emoções)...',
      });
    }

    const rawResults = await classifier(win.samples, { topk: 6 });
    if (!Array.isArray(rawResults) || rawResults.length === 0) continue;

    const scores = { neutral: 0, happy: 0, angry: 0, disgust: 0, fear: 0, sad: 0 };
    let winTopKey = 'neutral';
    let winTopVal = -1;

    for (const item of rawResults) {
      const key = String(item.label || '').toLowerCase().trim();
      const val = Math.max(0, Math.min(1, Number(item.score) || 0));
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

  const dominant = emotions[0] || { key: 'neutral', label: 'Neutro / Calmo', score: 0 };

  return {
    model: SER_MODEL_ID,
    dominantKey: dominant.key,
    dominantLabel: dominant.label,
    confidence: dominant.score,
    emotions: emotions.slice(0, 4), // Top 4 crisp emotions for mobile cards
    allEmotions: emotions,
    rawScores,
    windows: windowReports,
  };
}

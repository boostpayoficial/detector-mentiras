import { pipeline, env } from '@huggingface/transformers';

// Configure Transformers.js for safe browser-only WASM/ONNX execution
env.allowLocalModels = false;
env.useBrowserCache = true;

export const SER_MODEL_ID = 'onnx-community/wav2vec2-base-superb-er-ONNX';

const LABEL_MAP = {
  neu: { label: 'Neutro', short: 'Neutro' },
  hap: { label: 'Feliz / Positivo', short: 'Positivo' },
  ang: { label: 'Raiva / Tenso', short: 'Tenso' },
  sad: { label: 'Triste / Inseguro', short: 'Inseguro' },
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
 * Lazily initializes the quantized Wav2Vec2 SUPERB Speech Emotion Recognition pipeline.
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
          text: 'Preparando rede neural de emoção...',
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
        dtype: 'q4',
        progress_callback: progressCallback,
      });
      loadedReady = true;
      return pipe;
    } catch (err) {
      console.warn('[SER] Falha com dtype q4, tentando fp16:', err?.message);
      try {
        const pipe = await pipeline('audio-classification', SER_MODEL_ID, {
          dtype: 'fp16',
          progress_callback: progressCallback,
        });
        loadedReady = true;
        return pipe;
      } catch (err2) {
        console.warn('[SER] Falha com dtype fp16, tentando fp32:', err2?.message);
        try {
          const pipe = await pipeline('audio-classification', SER_MODEL_ID, {
            dtype: 'fp32',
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

/**
 * Fallback linear interpolation resampler if OfflineAudioContext is unavailable.
 */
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

/**
 * High-quality resampling to 16 kHz mono with a gentle 80 Hz high-pass filter
 * to eliminate rumble/wind noise that causes false vocal-stress readings.
 */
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

    // Gentle high-pass filter removes <80 Hz rumble/handling noise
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

/**
 * Trims leading and trailing silence and returns the trimmed PCM plus start offset in seconds.
 */
function trimSilence(samples, sampleRate) {
  const blockSize = Math.floor(sampleRate * 0.05); // 50ms blocks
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

  // Keep a tiny 100ms breathing margin around speech
  const padBlocks = 2;
  const startIdx = Math.max(0, (firstActive - padBlocks) * blockSize);
  const endIdx = Math.min(samples.length, (lastActive + 1 + padBlocks) * blockSize);

  return {
    audio: samples.subarray(startIdx, endIdx),
    offsetSec: startIdx / sampleRate,
  };
}

/**
 * Normalizes audio amplitude (RMS + peak cap) so quiet WhatsApp voice notes
 * match the dynamic range expected by Wav2Vec2 without clipping.
 */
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
  // Cap gain to prevent boosting background hiss excessively or clipping
  gain = Math.min(gain, 0.92 / peak, 12);

  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = Math.max(-0.98, Math.min(0.98, samples[i] * gain));
  }
  return out;
}

/**
 * Splits preprocessed 16 kHz audio into overlapping ~6s windows so long
 * WhatsApp voice notes are analyzed end-to-end instead of truncated at 15s.
 */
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
    // Skip tiny tail fragments under 1.2s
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

function computeRms(arr) {
  if (!arr.length) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i] * arr[i];
  return Math.sqrt(sum / arr.length);
}

/**
 * Runs preprocessed, sliding-window Speech Emotion Recognition inference.
 * Returns aggregated probabilities + per-window emotional timeline.
 */
export async function classifyEmotionFromPcm(samples, sampleRate, onProgress) {
  const classifier = await loadEmotionModel(onProgress);

  if (onProgress) {
    onProgress({
      stage: 'preprocessing',
      progress: 100,
      text: 'Filtrando ruído e normalizando áudio (16 kHz)...',
    });
  }

  // 1. High-quality resample + 80 Hz high-pass filter
  const filtered16k = await resampleAndFilterTo16k(samples, sampleRate);
  // 2. Trim leading/trailing silence
  const { audio: trimmed, offsetSec } = trimSilence(filtered16k, TARGET_SAMPLE_RATE);
  // 3. Soft RMS/peak normalization
  const normalized = normalizeAudio(trimmed);
  // 4. Sliding windows over the entire utterance (up to 60s)
  const windows = buildSlidingWindows(normalized, offsetSec);

  const weightedSums = { neu: 0, hap: 0, ang: 0, sad: 0 };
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
          : 'Executando rede neural Wav2Vec2 SER...',
      });
    }

    const rawResults = await classifier(win.samples, { topk: 4 });
    if (!Array.isArray(rawResults) || rawResults.length === 0) continue;

    const scores = { neu: 0, hap: 0, ang: 0, sad: 0 };
    let winTopKey = 'neu';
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

    // Weight each window by vocal energy & duration so active speech counts more than quiet pauses
    const durationWeight = Math.max(0.5, win.endSec - win.startSec);
    const weight = durationWeight * Math.max(0.05, win.rms);
    totalWeight += weight;

    for (const k of Object.keys(weightedSums)) {
      weightedSums[k] += scores[k] * weight;
    }

    const winStress = Math.round(
      Math.max(0, Math.min(100, (scores.ang * 95 + scores.sad * 58 + (1 - scores.neu - scores.hap) * 12))),
    );

    windowReports.push({
      startSec: win.startSec,
      endSec: win.endSec,
      midSec: Number(((win.startSec + win.endSec) / 2).toFixed(1)),
      dominantKey: winTopKey,
      dominantLabel: LABEL_MAP[winTopKey]?.label || winTopKey,
      confidence: Math.round(winTopVal * 100),
      stress: winStress,
    });
  }

  if (totalWeight <= 0 || windowReports.length === 0) {
    throw new Error('O modelo neural não conseguiu classificar nenhum trecho do áudio.');
  }

  // Convert weighted sums to exact integer percentages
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

  const dominant = emotions[0] || { key: 'neu', label: 'Neutro', score: 0 };

  return {
    model: SER_MODEL_ID,
    dominantKey: dominant.key,
    dominantLabel: dominant.label,
    confidence: dominant.score,
    emotions,
    rawScores,
    windows: windowReports,
  };
}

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
const MAX_DURATION_SEC = 15; // Keep mobile inference fast and low-memory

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
      // Fallback to fp16 if q4 isn't supported in this runtime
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
 * Resamples a mono Float32Array to 16 kHz required by Wav2Vec2.
 */
export async function resampleTo16k(samples, sourceSampleRate) {
  const maxInputSamples = Math.min(samples.length, Math.floor(sourceSampleRate * MAX_DURATION_SEC));
  const sliced = samples.length > maxInputSamples
    ? samples.subarray(0, maxInputSamples)
    : samples;

  if (sourceSampleRate === TARGET_SAMPLE_RATE) {
    return sliced;
  }

  // Fast linear interpolation resampler (works identically across all mobile WebViews)
  const ratio = sourceSampleRate / TARGET_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.floor(sliced.length / ratio));
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = sliced[idx] ?? 0;
    const b = sliced[Math.min(idx + 1, sliced.length - 1)] ?? a;
    output[i] = a + (b - a) * frac;
  }

  return output;
}

/**
 * Runs Speech Emotion Recognition inference on mono PCM audio.
 * Returns normalized probabilities for neu / hap / ang / sad.
 */
export async function classifyEmotionFromPcm(samples, sampleRate, onProgress) {
  const classifier = await loadEmotionModel(onProgress);

  if (onProgress) {
    onProgress({
      stage: 'inferring',
      progress: 100,
      text: 'Executando inferência neural na voz...',
    });
  }

  const audio16k = await resampleTo16k(samples, sampleRate);
  const rawResults = await classifier(audio16k, { topk: 4 });

  if (!Array.isArray(rawResults) || rawResults.length === 0) {
    throw new Error('O modelo neural não retornou probabilidades de emoção.');
  }

  const byKey = { neu: 0, hap: 0, ang: 0, sad: 0 };
  const emotions = rawResults
    .map((item) => {
      const key = String(item.label || '').toLowerCase().trim();
      const scorePct = Math.round(Math.max(0, Math.min(1, Number(item.score) || 0)) * 100);
      if (key in byKey) byKey[key] = scorePct;
      const mapped = LABEL_MAP[key] || { label: item.label || 'Neutro', short: item.label || 'Neutro' };
      return {
        key,
        label: mapped.label,
        score: scorePct,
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
    rawScores: byKey,
  };
}

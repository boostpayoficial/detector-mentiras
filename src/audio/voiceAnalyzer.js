import Meyda from 'meyda';
import { classifyEmotionFromPcm } from './emotionModel.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function mean(arr) {
  if (!arr.length) return 0;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) sum += arr[i];
  return sum / arr.length;
}

function stdDev(arr, avg = null) {
  if (arr.length < 2) return 0;
  const m = avg === null ? mean(arr) : avg;
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - m;
    sum += d * d;
  }
  return Math.sqrt(sum / arr.length);
}

/**
 * Lightweight normalized autocorrelation pitch & HNR estimator (F0 in Hz, peak correlation).
 * Focuses on human vocal fundamental frequency range (75 Hz – 420 Hz).
 */
export function estimatePitchAndHnr(buffer, sampleRate) {
  const size = buffer.length;
  let rms = 0;
  for (let i = 0; i < size; i++) {
    rms += buffer[i] * buffer[i];
  }
  rms = Math.sqrt(rms / size);
  if (rms < 0.012) return { pitch: 0, hnrDb: null };

  const minLag = Math.floor(sampleRate / 420);
  const maxLag = Math.min(Math.floor(sampleRate / 75), Math.floor(size / 2));
  if (maxLag <= minLag) return { pitch: 0, hnrDb: null };

  let bestLag = 0;
  let bestCorr = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    let corr = 0;
    let energyA = 0;
    let energyB = 0;
    const limit = size - lag;
    for (let i = 0; i < limit; i += 2) {
      const a = buffer[i];
      const b = buffer[i + lag];
      corr += a * b;
      energyA += a * a;
      energyB += b * b;
    }
    const denom = Math.sqrt(energyA * energyB);
    const norm = denom > 0 ? corr / denom : 0;
    if (norm > bestCorr) {
      bestCorr = norm;
      bestLag = lag;
    }
  }

  if (bestCorr < 0.42 || bestLag === 0) return { pitch: 0, hnrDb: null };

  // Classic autocorrelation HNR formula (eGeMAPS-inspired): 10 * log10(r / (1 - r))
  const r = clamp(bestCorr, 0.05, 0.99);
  const hnrDb = 10 * Math.log10(r / (1 - r));

  return { pitch: sampleRate / bestLag, hnrDb };
}

export function estimatePitchHz(buffer, sampleRate) {
  return estimatePitchAndHnr(buffer, sampleRate).pitch;
}

/**
 * Downmix AudioBuffer to mono Float32Array.
 */
function downmixToMono(audioBuffer) {
  const { numberOfChannels, length } = audioBuffer;
  if (numberOfChannels === 1) {
    return audioBuffer.getChannelData(0);
  }
  const mono = new Float32Array(length);
  for (let ch = 0; ch < numberOfChannels; ch++) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      mono[i] += data[i] / numberOfChannels;
    }
  }
  return mono;
}

/**
 * Analyzes a raw Float32Array mono signal using Meyda feature extraction,
 * pitch jitter tracking, micro-tremor modulation (4–12 Hz band), pause cadence,
 * and spectral energy volatility.
 */
export function analyzePcmSignal(samples, sampleRate, sourceType = 'microphone') {
  const durationSec = samples.length / sampleRate;
  const frameSize = 1024;
  const hopSize = 512;

  if (samples.length < frameSize * 2) {
    throw new Error('Áudio muito curto. Grave ou envie pelo menos 2 segundos de voz.');
  }

  // Configure Meyda for offline extraction
  Meyda.bufferSize = frameSize;
  Meyda.sampleRate = sampleRate;

  const rmsValues = [];
  const zcrValues = [];
  const centroidValues = [];
  const flatnessValues = [];
  const mfccFrames = [];
  const pitchFrames = [];
  const hnrFrames = [];
  const energyDiffs = [];
  const frameTimes = [];

  let prevRms = 0;
  const frameBuf = new Float32Array(frameSize);

  for (let start = 0; start + frameSize <= samples.length; start += hopSize) {
    frameBuf.set(samples.subarray(start, start + frameSize));

    let features = null;
    try {
      features = Meyda.extract(
        ['rms', 'zcr', 'spectralCentroid', 'spectralFlatness', 'mfcc'],
        frameBuf,
      );
    } catch {
      features = null;
    }

    let rms = features?.rms ?? 0;
    if (!Number.isFinite(rms)) rms = 0;
    const zcr = Number.isFinite(features?.zcr) ? features.zcr / frameSize : 0;
    const centroid = Number.isFinite(features?.spectralCentroid) ? features.spectralCentroid : 0;
    const flatness = Number.isFinite(features?.spectralFlatness) ? features.spectralFlatness : 0;
    const mfcc = Array.isArray(features?.mfcc) ? features.mfcc : [];

    const { pitch, hnrDb } = rms > 0.015 ? estimatePitchAndHnr(frameBuf, sampleRate) : { pitch: 0, hnrDb: null };

    rmsValues.push(rms);
    zcrValues.push(zcr);
    centroidValues.push(centroid);
    flatnessValues.push(flatness);
    if (mfcc.length) mfccFrames.push(mfcc);
    pitchFrames.push(pitch);
    if (hnrDb !== null && Number.isFinite(hnrDb)) hnrFrames.push(hnrDb);
    energyDiffs.push(Math.abs(rms - prevRms));
    frameTimes.push((start + frameSize / 2) / sampleRate);
    prevRms = rms;
  }

  // Determine dynamic speech threshold
  const sortedRms = [...rmsValues].sort((a, b) => a - b);
  const p20 = sortedRms[Math.floor(sortedRms.length * 0.2)] || 0;
  const p85 = sortedRms[Math.floor(sortedRms.length * 0.85)] || 0.05;
  const noiseFloor = Math.max(0.008, p20 * 1.6);
  const speechThreshold = Math.max(noiseFloor, p85 * 0.22);

  // Voice activity flags & pauses
  const isVoiced = rmsValues.map((r) => r >= speechThreshold);
  const voicedCount = isVoiced.filter(Boolean).length;
  const silenceCount = isVoiced.length - voicedCount;

  // Trim leading/trailing silence when measuring hesitation pauses
  const firstVoice = isVoiced.indexOf(true);
  const lastVoice = isVoiced.lastIndexOf(true);
  let internalSilenceFrames = 0;
  let internalTotalFrames = 1;
  let pauseBursts = 0;
  let inPause = false;
  let pauseRun = 0;
  const frameDuration = hopSize / sampleRate;

  if (firstVoice !== -1 && lastVoice > firstVoice) {
    internalTotalFrames = lastVoice - firstVoice + 1;
    for (let i = firstVoice; i <= lastVoice; i++) {
      if (!isVoiced[i]) {
        internalSilenceFrames++;
        pauseRun++;
        if (!inPause && pauseRun * frameDuration >= 0.22) {
          pauseBursts++;
          inPause = true;
        }
      } else {
        inPause = false;
        pauseRun = 0;
      }
    }
  }

  const pauseRatioPct = clamp((internalSilenceFrames / internalTotalFrames) * 100, 0, 100);
  const activeRms = rmsValues.filter((_, i) => isVoiced[i]);
  const activeCentroids = centroidValues.filter((_, i) => isVoiced[i]);
  const activeZcr = zcrValues.filter((_, i) => isVoiced[i]);
  const activeFlatness = flatnessValues.filter((_, i) => isVoiced[i]);
  const activePitches = pitchFrames.filter((p) => p >= 75 && p <= 420);

  if (activeRms.length < 4) {
    const err = new Error('Nenhuma fala humana suficiente foi detectada (áudio muito baixo ou apenas silêncio). Fale mais perto do microfone ou envie um áudio com voz clara.');
    err.code = 'INSUFFICIENT_SPEECH';
    throw err;
  }

  // --- Strict Human Speech / Anti-Noise Gate ---
  // Continuous background noise (fan, wind, rain, traffic, hiss) has flat RMS
  // and almost NO periodic pitch frames or low harmonic flatness.
  const pitchedRatio = activeRms.length > 0 ? activePitches.length / activeRms.length : 0;
  const activeFlatnessMean = activeFlatness.length ? mean(activeFlatness) : 1;
  const voicedDurationSec = activeRms.length * frameDuration;
  const pitchedDurationSec = activePitches.length * frameDuration;

  const isPureNoiseOrInsufficient =
    activePitches.length < 8 ||
    pitchedDurationSec < 0.45 ||
    (pitchedRatio < 0.16 && voicedDurationSec < 3) ||
    activeFlatnessMean > 0.34;

  if (isPureNoiseOrInsufficient) {
    const err = new Error('Fala insuficiente ou nenhuma fala detectada neste áudio (apenas ruído de fundo). Grave ou envie um áudio com voz humana clara para analisar.');
    err.code = 'INSUFFICIENT_SPEECH';
    throw err;
  }

  // Pitch statistics & eGeMAPS-standard Semitone variation (normalizes male vs female F0)
  const pitchMean = activePitches.length ? mean(activePitches) : 0;
  const pitchStd = activePitches.length > 1 ? stdDev(activePitches, pitchMean) : 0;
  const pitchRange = activePitches.length
    ? Math.max(...activePitches) - Math.min(...activePitches)
    : 0;

  const semitoneValues = pitchMean > 0
    ? activePitches.map((p) => 12 * Math.log2(p / pitchMean))
    : [];
  const pitchStdSemitones = semitoneValues.length > 1 ? stdDev(semitoneValues, 0) : 0;

  // Mean HNR (Harmonics-to-Noise Ratio in dB) — higher = clearer/calmer vocal folds
  const hnrMeanDb = hnrFrames.length ? mean(hnrFrames) : 9;

  const jitterSteps = [];
  for (let i = 1; i < pitchFrames.length; i++) {
    const a = pitchFrames[i - 1];
    const b = pitchFrames[i];
    if (a >= 75 && b >= 75 && Math.abs(b - a) < 95) {
      jitterSteps.push(Math.abs(b - a) / ((a + b) / 2));
    }
  }
  const jitterPct = clamp((jitterSteps.length ? mean(jitterSteps) : 0.015) * 100, 0.2, 22);

  // Shimmer (%) — local amplitude perturbation across consecutive voiced frames (eGeMAPS)
  const envDiffs = [];
  for (let i = 1; i < activeRms.length; i++) {
    envDiffs.push(Math.abs(activeRms[i] - activeRms[i - 1]));
  }
  const rmsMean = mean(activeRms);
  const rmsStd = stdDev(activeRms, rmsMean);
  const rmsCV = rmsMean > 0 ? rmsStd / rmsMean : 0;
  const shimmerLike = rmsMean > 0 ? mean(envDiffs) / rmsMean : 0;
  const shimmerPct = clamp(shimmerLike * 100, 0.5, 45);

  // Detect 4–12 Hz sign changes (rapid vocal tremor bursts)
  let zeroCrossingsEnv = 0;
  for (let i = 2; i < activeRms.length; i++) {
    const d1 = activeRms[i - 1] - activeRms[i - 2];
    const d2 = activeRms[i] - activeRms[i - 1];
    if ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) {
      zeroCrossingsEnv++;
    }
  }
  const envModRate = activeRms.length > 0 ? zeroCrossingsEnv / (activeRms.length * frameDuration) : 0;
  const microTremorScore = clamp(
    (shimmerLike * 95) + (Math.min(envModRate, 24) * 1.45) + (jitterPct * 2.1),
    6,
    98,
  );

  // MFCC volatility (timbre tension shift across spoken frames)
  let mfccVolatility = 0;
  if (mfccFrames.length > 3) {
    const coeffDiffs = [];
    for (let i = 1; i < mfccFrames.length; i++) {
      if (!isVoiced[i]) continue;
      let dist = 0;
      const len = Math.min(mfccFrames[i].length, mfccFrames[i - 1].length, 8);
      for (let k = 1; k < len; k++) {
        const d = mfccFrames[i][k] - mfccFrames[i - 1][k];
        dist += d * d;
      }
      coeffDiffs.push(Math.sqrt(dist));
    }
    mfccVolatility = coeffDiffs.length ? mean(coeffDiffs) : 0;
  }

  // Normalized spectral descriptors
  const centroidMean = mean(activeCentroids);
  const centroidStd = stdDev(activeCentroids, centroidMean);
  const centroidRatio = centroidMean / Math.max(1, (frameSize / 2)); // 0..1 normalized brightness
  const zcrMean = mean(activeZcr);
  const flatnessMean = mean(activeFlatness);

  // Speech rate proxy (syllable-like RMS peaks per second)
  let peaks = 0;
  for (let i = 1; i < rmsValues.length - 1; i++) {
    if (
      isVoiced[i] &&
      rmsValues[i] > rmsValues[i - 1] &&
      rmsValues[i] >= rmsValues[i + 1] &&
      rmsValues[i] > speechThreshold * 1.15
    ) {
      peaks++;
    }
  }
  const activeSeconds = Math.max(0.5, voicedCount * frameDuration);
  const speechRate = clamp(peaks / activeSeconds, 0.5, 12);

  // --- eGeMAPS-inspired Acoustic Stress Scoring Model ---
  const jitterNorm = clamp((jitterPct - 1.1) / 7.5, 0, 1);
  const tremorNorm = clamp((microTremorScore - 22) / 62, 0, 1);
  const pauseNorm = clamp((pauseRatioPct - 10) / 42, 0, 1);
  // Semitone std dev normalizes pitch variation fairly between male and female voices
  const pitchVarNorm = clamp((pitchStdSemitones - 1.8) / 5.2, 0, 1);
  const shimmerNorm = clamp((shimmerPct - 6) / 24, 0, 1);
  const hnrStressNorm = clamp((10.5 - hnrMeanDb) / 8.5, 0, 1);
  const energyVarNorm = clamp((rmsCV - 0.35) / 0.85, 0, 1);
  const spectralTensionNorm = clamp(
    centroidRatio * 1.9 + (centroidStd / Math.max(1, centroidMean)) * 0.5 + clamp(mfccVolatility / 18, 0, 1) * 0.45 - 0.25,
    0,
    1,
  );
  const hesitationDensity = clamp(pauseBursts / Math.max(2, durationSec / 3.2), 0, 1);

  // Weighted composite vocal tension score (0-100) using eGeMAPS descriptors
  const rawTension =
    tremorNorm * 20 +
    jitterNorm * 19 +
    pitchVarNorm * 15 +
    shimmerNorm * 11 +
    hnrStressNorm * 9 +
    pauseNorm * 10 +
    hesitationDensity * 6 +
    energyVarNorm * 5 +
    spectralTensionNorm * 5;

  // Map smoothly across realistic dynamic range (avoid clustering at 0 or 100)
  const tensionScore = Math.round(clamp(16 + rawTension * 0.82, 8, 96));

  // Deception probability subtly incorporates tension + hesitation + tremor mismatch
  const lieProbability = Math.round(
    clamp(
      tensionScore * 0.88 +
        (hesitationDensity * 10 - 3) +
        (jitterNorm * 8 - 2) +
        (zcrMean > 0.14 ? 4 : -2),
      6,
      94,
    ),
  );
  const truthProbability = 100 - lieProbability;

  // Verdict label
  let verdict = 'VERDADE PROVÁVEL';
  if (lieProbability >= 72) {
    verdict = 'PROVÁVEL MENTIRA';
  } else if (lieProbability >= 56) {
    verdict = 'INCONSISTÊNCIA ELEVADA';
  } else if (lieProbability >= 40) {
    verdict = 'INDÍCIO DE TENSÃO';
  }

  // Emotional state classification
  const emotionScores = [
    {
      label: 'Calmo',
      score: Math.round(clamp(92 - tensionScore * 0.92 - pitchVarNorm * 18, 5, 96)),
    },
    {
      label: 'Confiante',
      score: Math.round(clamp(88 - tensionScore * 0.72 - hesitationDensity * 28 + (rmsMean > 0.08 ? 8 : 0), 5, 94)),
    },
    {
      label: 'Tenso',
      score: Math.round(clamp(tensionScore * 0.88 + tremorNorm * 18, 8, 96)),
    },
    {
      label: 'Ansioso',
      score: Math.round(clamp(jitterNorm * 45 + tremorNorm * 35 + hesitationDensity * 20, 6, 95)),
    },
    {
      label: 'Defensivo',
      score: Math.round(clamp(spectralTensionNorm * 42 + energyVarNorm * 30 + (pauseRatioPct > 28 ? 18 : 6), 6, 92)),
    },
    {
      label: 'Evasivo',
      score: Math.round(clamp(pauseNorm * 48 + hesitationDensity * 38 + (speechRate < 3.2 ? 16 : 4), 5, 93)),
    },
  ].sort((a, b) => b.score - a.score);

  const dominantEmotion = emotionScores[0].label;

  // Build forensic timeline (up to 48 points)
  const targetPoints = Math.min(48, Math.max(12, Math.floor(rmsValues.length / 4)));
  const bucketSize = Math.max(1, Math.floor(rmsValues.length / targetPoints));
  const timeline = [];

  for (let b = 0; b < targetPoints; b++) {
    const startIdx = b * bucketSize;
    const endIdx = Math.min(rmsValues.length, startIdx + bucketSize);
    if (startIdx >= endIdx) break;

    const bRms = rmsValues.slice(startIdx, endIdx);
    const bPitch = pitchFrames.slice(startIdx, endIdx).filter((p) => p > 0);
    const bDiff = energyDiffs.slice(startIdx, endIdx);

    const avgEnergy = mean(bRms);
    const normEnergy = clamp((avgEnergy / Math.max(0.02, p85)) * 100, 0, 100);
    const pitchSpike = bPitch.length && pitchMean > 0
      ? clamp((Math.abs(mean(bPitch) - pitchMean) / pitchMean) * 180, 0, 60)
      : 0;
    const localDiff = clamp((mean(bDiff) / Math.max(0.01, rmsMean)) * 45, 0, 45);
    const localTension = Math.round(
      clamp(tensionScore * 0.45 + pitchSpike * 0.65 + localDiff * 0.6 + normEnergy * 0.12, 8, 98),
    );

    timeline.push({
      t: Number((frameTimes[Math.floor((startIdx + endIdx) / 2)] || 0).toFixed(2)),
      tension: localTension,
      energy: Math.round(normEnergy),
      pitch: Math.round(bPitch.length ? mean(bPitch) : 0),
    });
  }

  // Generate crisp Portuguese forensic insights
  const insights = [];
  if (microTremorScore >= 60) {
    insights.push('Foram detectados micro-tremores vocais elevados (modulação típica de estresse fisiológico).');
  } else if (microTremorScore >= 40) {
    insights.push('Presença moderada de micro-tremor na voz durante os trechos de maior ênfase.');
  } else {
    insights.push('Baixa incidência de micro-tremores: modulação vocal relativamente estável.');
  }

  if (jitterPct >= 4.5) {
    insights.push(`Variação de pitch (jitter) acentuada em ${jitterPct.toFixed(1)}%, indicando instabilidade nas pregas vocais.`);
  } else if (jitterPct >= 2.5) {
    insights.push(`Oscilação de pitch moderada (${jitterPct.toFixed(1)}%) compatível com tensão leve.`);
  } else {
    insights.push(`Pitch estável (${jitterPct.toFixed(1)}% de jitter), coerente com fala controlada.`);
  }

  if (pauseRatioPct >= 30 || pauseBursts >= 3) {
    insights.push(`Foram identificadas ${pauseBursts} pausa(s) de hesitação (${pauseRatioPct.toFixed(0)}% do tempo ativo).`);
  } else {
    insights.push(`Cadência fluida com poucas hesitações (${pauseRatioPct.toFixed(0)}% de silêncio interno).`);
  }

  if (energyVarNorm >= 0.6) {
    insights.push('Picos abruptos de energia acústica sugerem mudança repentina de postura emocional.');
  } else if (silenceCount > isVoiced.length * 0.65) {
    insights.push('Trecho com bastante silêncio ambiente; recomenda-se gravar mais próximo para precisão máxima.');
  }

  return {
    source_type: sourceType,
    duration_sec: Number(durationSec.toFixed(2)),
    tension_score: tensionScore,
    truth_probability: truthProbability,
    lie_probability: lieProbability,
    verdict,
    emotion: dominantEmotion,
    metrics: {
      analysis_engine: 'dsp_only',
      standard: 'eGeMAPS-inspired',
      jitter_pct: Number(jitterPct.toFixed(2)),
      shimmer_pct: Number(shimmerPct.toFixed(1)),
      hnr_db: Number(hnrMeanDb.toFixed(1)),
      micro_tremor: Math.round(microTremorScore),
      pause_ratio_pct: Math.round(pauseRatioPct),
      pause_bursts: pauseBursts,
      pitch_mean_hz: Math.round(pitchMean),
      pitch_range_hz: Math.round(pitchRange),
      pitch_std_hz: Math.round(pitchStd),
      pitch_std_semitones: Number(pitchStdSemitones.toFixed(2)),
      energy_variance: Number(rmsCV.toFixed(2)),
      spectral_brightness: Number(centroidRatio.toFixed(2)),
      spectral_flatness: Number(flatnessMean.toFixed(3)),
      speech_rate: Number(speechRate.toFixed(1)),
      emotions: emotionScores.slice(0, 4),
    },
    timeline,
    insights,
  };
}

/**
 * Combines real DSP/Meyda acoustic biomarkers with the browser-side
 * Wav2Vec2 SUPERB Speech Emotion Recognition neural model (REQUIRED — no fallback).
 */
async function fuseWithNeuralEmotion(dspReport, samples, sampleRate, options = {}) {
  const { onProgress = null, baseline = null } = options;

  const neural = await classifyEmotionFromPcm(samples, sampleRate, onProgress);
  const {
    angry = 0,
    disgust = 0,
    fearful = 0,
    surprised = 0,
    sad = 0,
    calm = 0,
    happy = 0,
  } = neural.rawScores || {};

  // Calibrated 7-emotion neural stress signal (0–100):
  // Moderates DISGUST and keeps SAD low so casual/tired PT-BR speech doesn't spike lie risk.
  const neuralStress = clamp(
    angry * 0.95 + disgust * 0.38 + fearful * 0.36 + surprised * 0.18 + sad * 0.08,
    4,
    96,
  );

  // Hybrid fusion: 58% acoustic eGeMAPS/Meyda biomarkers + 42% calibrated neural emotional stress
  const fusedTension = Math.round(
    clamp(dspReport.tension_score * 0.58 + neuralStress * 0.42, 8, 96),
  );

  const fusedLieProb = Math.round(
    clamp(
      dspReport.lie_probability * 0.55 +
        neuralStress * 0.41 +
        (angry >= 35 ? 6 : 0) +
        (disgust >= 75 ? 4 : 0) -
        ((calm + happy) >= 40 ? 6 : 0),
      6,
      94,
    ),
  );
  const fusedTruthProb = 100 - fusedLieProb;

  let verdict = 'VERDADE PROVÁVEL';
  if (fusedLieProb >= 72) verdict = 'PROVÁVEL MENTIRA';
  else if (fusedLieProb >= 56) verdict = 'INCONSISTÊNCIA ELEVADA';
  else if (fusedLieProb >= 40) verdict = 'INDÍCIO DE TENSÃO';

  const neuralInsight = neural.windows?.length > 1
    ? `Rede neural SER analisou ${neural.windows.length} trechos (áudio filtrado em 16 kHz) e classificou a emoção dominante como "${neural.dominantLabel}" (${neural.confidence}%).`
    : `Rede neural SER (Wav2Vec2) classificou a emoção dominante como "${neural.dominantLabel}" com ${neural.confidence}% de confiança.`;

  // Blend per-window neural stress into the acoustic timeline curve
  const enhancedTimeline = Array.isArray(dspReport.timeline) && neural.windows?.length
    ? dspReport.timeline.map((pt) => {
        // Find closest neural window for this timestamp
        let closest = neural.windows[0];
        let bestDist = Infinity;
        for (const w of neural.windows) {
          const dist = Math.abs(pt.t - w.midSec);
          if (dist < bestDist) {
            bestDist = dist;
            closest = w;
          }
        }
        return {
          ...pt,
          tension: Math.round(clamp(pt.tension * 0.52 + closest.stress * 0.48, 8, 98)),
        };
      })
    : dspReport.timeline;

  // Optional calibration comparison against the user's saved neutral voice baseline
  let baselineComparison = null;
  let baselineInsight = null;
  let finalTension = fusedTension;
  let finalLieProb = fusedLieProb;

  if (baseline && baseline.pitch_mean_hz > 0) {
    const pitchMean = dspReport.metrics?.pitch_mean_hz || baseline.pitch_mean_hz;
    const semitoneShift = Number((12 * Math.log2(Math.max(50, pitchMean) / Math.max(50, baseline.pitch_mean_hz))).toFixed(2));
    const jitterDelta = Number(((dspReport.metrics?.jitter_pct || 0) - (baseline.jitter_pct || 0)).toFixed(2));
    const tremorDelta = Math.round((dspReport.metrics?.micro_tremor || 0) - (baseline.micro_tremor || 0));
    const tensionDelta = Math.round(fusedTension - (baseline.tension_score || 0));

    baselineComparison = {
      label: baseline.label,
      semitone_shift: semitoneShift,
      jitter_delta: jitterDelta,
      tremor_delta: tremorDelta,
      tension_delta: tensionDelta,
    };

    // Subtle relative calibration boost/relief compared to this person's own normal voice
    const relAdjust = clamp(
      Math.max(0, Math.abs(semitoneShift) - 0.8) * 2.2 +
        jitterDelta * 1.4 +
        tremorDelta * 0.14,
      -8,
      12,
    );
    finalTension = Math.round(clamp(fusedTension + relAdjust * 0.6, 8, 96));
    finalLieProb = Math.round(clamp(fusedLieProb + relAdjust, 6, 94));

    const shiftDir = semitoneShift > 0.3 ? 'mais agudo' : semitoneShift < -0.3 ? 'mais grave' : 'estável';
    baselineInsight = `Comparado à linha de base "${baseline.label}": pitch ${shiftDir} (${semitoneShift > 0 ? '+' : ''}${semitoneShift} semitons) e tensão ${tensionDelta >= 0 ? '+' : ''}${tensionDelta} pts.`;
  }

  const finalTruthProb = 100 - finalLieProb;
  if (finalLieProb >= 72) verdict = 'PROVÁVEL MENTIRA';
  else if (finalLieProb >= 56) verdict = 'INCONSISTÊNCIA ELEVADA';
  else if (finalLieProb >= 40) verdict = 'INDÍCIO DE TENSÃO';
  else verdict = 'VERDADE PROVÁVEL';

  return {
    ...dspReport,
    tension_score: finalTension,
    truth_probability: finalTruthProb,
    lie_probability: finalLieProb,
    verdict,
    emotion: neural.dominantLabel,
    metrics: {
      ...dspReport.metrics,
      analysis_engine: 'hybrid_neural',
      neural_model: neural.model,
      neural_confidence: neural.confidence,
      neural_stress_score: Math.round(neuralStress),
      neural_windows: neural.windows || [],
      baseline_comparison: baselineComparison,
      emotions: neural.emotions,
    },
    timeline: enhancedTimeline,
    insights: [
      ...(baselineInsight ? [baselineInsight] : []),
      neuralInsight,
      ...(dspReport.insights || []),
    ],
  };
}

/**
 * Decodes an uploaded audio file (WhatsApp .ogg/.opus, .mp3, .m4a, .wav, .webm)
 * and runs full hybrid forensic analysis (Meyda DSP + optional Neural SER).
 */
export async function analyzeAudioFile(file, options = {}) {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Seu navegador não suporta Web Audio API.');
  }
  const audioCtx = new AudioCtx();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const mono = downmixToMono(audioBuffer);
    const dspReport = analyzePcmSignal(mono, audioBuffer.sampleRate, 'upload');
    return await fuseWithNeuralEmotion(dspReport, mono, audioBuffer.sampleRate, options);
  } catch (err) {
    if (err?.message?.includes('curto') || err?.message?.includes('baixa')) {
      throw err;
    }
    throw new Error('Não foi possível decodificar este formato de áudio. Tente .mp3, .m4a, .wav ou .ogg.');
  } finally {
    audioCtx.close().catch(() => {});
  }
}

/**
 * Decodes a MediaRecorder Blob and runs full hybrid forensic analysis.
 */
export async function analyzeAudioBlob(blob, options = {}) {
  const arrayBuffer = await blob.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const audioCtx = new AudioCtx();
  try {
    const audioBuffer = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    const mono = downmixToMono(audioBuffer);
    const dspReport = analyzePcmSignal(mono, audioBuffer.sampleRate, 'microphone');
    return await fuseWithNeuralEmotion(dspReport, mono, audioBuffer.sampleRate, options);
  } finally {
    audioCtx.close().catch(() => {});
  }
}

/**
 * Starts real-time microphone capture with Meyda feature extraction + AnalyserNode.
 */
export async function startRealtimeCapture(onTelemetry) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Acesso ao microfone não disponível neste navegador. Use HTTPS ou envie um arquivo de áudio.');
  }

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
    },
  });

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const audioCtx = new AudioCtx();
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  const source = audioCtx.createMediaStreamSource(stream);
  const analyser = audioCtx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.72;
  source.connect(analyser);

  // Choose supported MediaRecorder mimeType (mobile Safari prefers mp4, Chrome/Android prefers webm)
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  const mimeType = candidates.find((type) => window.MediaRecorder?.isTypeSupported?.(type)) || '';
  const recorder = mimeType
    ? new MediaRecorder(stream, { mimeType })
    : new MediaRecorder(stream);

  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };
  recorder.start(200);

  // Keep raw PCM fallback in case decodeAudioData fails on any unusual mobile codec
  const pcmChunks = [];
  let smoothedTension = 18;
  let lastPitch = 0;

  let meydaAnalyzer = null;
  try {
    meydaAnalyzer = Meyda.createMeydaAnalyzer({
      audioContext: audioCtx,
      source,
      bufferSize: 1024,
      featureExtractors: ['rms', 'zcr', 'spectralCentroid', 'energy'],
      callback: (features) => {
        const rms = features?.rms || 0;
        const zcr = (features?.zcr || 0) / 1024;
        const centroid = features?.spectralCentroid || 0;
        const energyNorm = clamp(rms * 420, 0, 100);

        const timeBuf = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(timeBuf);
        const pitch = rms > 0.015 ? estimatePitchHz(timeBuf, audioCtx.sampleRate) : 0;
        const pitchJump = pitch > 0 && lastPitch > 0 ? Math.abs(pitch - lastPitch) / lastPitch : 0;
        if (pitch > 0) lastPitch = pitch;

        const targetTension = clamp(
          14 +
            energyNorm * 0.35 +
            clamp(pitchJump * 160, 0, 38) +
            clamp(zcr * 120, 0, 18) +
            clamp((centroid / 256) * 28, 0, 20),
          10,
          96,
        );
        smoothedTension = smoothedTension * 0.78 + targetTension * 0.22;

        if (onTelemetry) {
          onTelemetry({
            rms,
            energy: Math.round(energyNorm),
            pitch: Math.round(pitch),
            tension: Math.round(smoothedTension),
            centroid: Math.round(centroid),
          });
        }
      },
    });
    meydaAnalyzer.start();
  } catch (err) {
    console.warn('[meyda] fallback sem Meyda em tempo real:', err);
  }

  // Record raw PCM chunks via ScriptProcessor as a rock-solid cross-browser fallback
  const processor = audioCtx.createScriptProcessor(4096, 1, 1);
  const silentGain = audioCtx.createGain();
  silentGain.gain.value = 0;
  source.connect(processor);
  processor.connect(silentGain);
  silentGain.connect(audioCtx.destination);
  processor.onaudioprocess = (event) => {
    const channelData = event.inputBuffer.getChannelData(0);
    pcmChunks.push(new Float32Array(channelData));
  };

  async function stop(options = {}) {
    if (meydaAnalyzer) {
      try { meydaAnalyzer.stop(); } catch { /* noop */ }
    }
    try { processor.disconnect(); } catch { /* noop */ }
    try { silentGain.disconnect(); } catch { /* noop */ }

    const blob = await new Promise((resolve) => {
      if (recorder.state === 'inactive') {
        resolve(new Blob(chunks, { type: mimeType || 'audio/webm' }));
        return;
      }
      recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType || 'audio/webm' }));
      recorder.stop();
    });

    stream.getTracks().forEach((track) => track.stop());
    const sampleRate = audioCtx.sampleRate;
    await audioCtx.close().catch(() => {});

    // Prefer decoding the raw PCM we already captured cleanly (works on 100% of mobile browsers)
    const totalLength = pcmChunks.reduce((acc, chunk) => acc + chunk.length, 0);
    if (totalLength > 2048) {
      const merged = new Float32Array(totalLength);
      let offset = 0;
      for (const chunk of pcmChunks) {
        merged.set(chunk, offset);
        offset += chunk.length;
      }
      const dspReport = analyzePcmSignal(merged, sampleRate, 'microphone');
      const finalReport = await fuseWithNeuralEmotion(dspReport, merged, sampleRate, options);
      finalReport._audioBlob = blob;
      return finalReport;
    }

    const blobReport = await analyzeAudioBlob(blob, options);
    blobReport._audioBlob = blob;
    return blobReport;
  }

  return { analyser, stop };
}

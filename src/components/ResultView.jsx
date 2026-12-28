import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  Activity,
  Waves,
  PauseCircle,
  Gauge,
  Share2,
  Check,
  Trash2,
  Brain,
  Info,
  Cpu,
  Image as ImageIcon,
  Play,
  Pause,
  Loader2,
  SlidersHorizontal,
  Lock,
  ExternalLink,
  Sparkles,
} from 'lucide-react';
import { shareOrDownloadCard } from '../utils/shareCard.js';
import { buildTrackedCheckoutUrl } from '../utils/checkoutUrl.js';

function getVerdictTheme(lieProb) {
  if (lieProb >= 72) {
    return {
      color: '#ef4444',
      textClass: 'text-rose-400',
      badgeClass: 'border-rose-500/40 bg-rose-500/12 text-rose-300',
      barClass: 'from-amber-500 via-orange-500 to-rose-500',
      icon: AlertTriangle,
    };
  }
  if (lieProb >= 56) {
    return {
      color: '#f97316',
      textClass: 'text-orange-400',
      badgeClass: 'border-orange-500/40 bg-orange-500/12 text-orange-300',
      barClass: 'from-amber-400 to-orange-500',
      icon: AlertTriangle,
    };
  }
  if (lieProb >= 40) {
    return {
      color: '#f59e0b',
      textClass: 'text-amber-400',
      badgeClass: 'border-amber-500/40 bg-amber-500/12 text-amber-300',
      barClass: 'from-emerald-400 to-amber-500',
      icon: Activity,
    };
  }
  return {
    color: '#10b981',
    textClass: 'text-emerald-400',
    badgeClass: 'border-emerald-500/40 bg-emerald-500/12 text-emerald-300',
    barClass: 'from-cyan-400 to-emerald-500',
    icon: ShieldCheck,
  };
}

function TimelineChart({ timeline = [], color, playProgress = null }) {
  if (!timeline.length) return null;

  const width = 320;
  const height = 104;
  const padX = 8;
  const padY = 10;

  const points = timeline.map((pt, i) => {
    const x = padX + (i / Math.max(1, timeline.length - 1)) * (width - padX * 2);
    const y = height - padY - ((pt.tension || 0) / 100) * (height - padY * 2);
    return { x, y, t: pt.t, tension: pt.tension };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${height - padY} L ${points[0].x.toFixed(1)} ${height - padY} Z`;

  const playX = playProgress !== null
    ? padX + Math.max(0, Math.min(1, playProgress)) * (width - padX * 2)
    : null;

  return (
    <div className="rounded-2xl border border-slate-800/90 bg-[#05090e] p-3">
      <div className="flex items-center justify-between text-[10px] font-mono-tabular uppercase tracking-wider text-slate-500 mb-2">
        <span>Curva de Tensão Vocal</span>
        <span>0% — 100%</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-24 overflow-visible">
        <defs>
          <linearGradient id="tensionArea" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.32" />
            <stop offset="100%" stopColor={color} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[25, 50, 75].map((pct) => {
          const y = height - padY - (pct / 100) * (height - padY * 2);
          return (
            <line
              key={pct}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="rgba(148,163,184,0.12)"
              strokeDasharray="4 4"
            />
          );
        })}
        <path d={areaPath} fill="url(#tensionArea)" />
        <path d={linePath} fill="none" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        {/* Peak tension markers (>= 68%) */}
        {points.map((p, idx) =>
          p.tension >= 68 ? (
            <circle key={idx} cx={p.x} cy={p.y} r="3" fill="#ef4444" stroke="#05090e" strokeWidth="1" />
          ) : null,
        )}
        {/* Live playhead while audio plays */}
        {playX !== null && (
          <line
            x1={playX}
            x2={playX}
            y1={padY - 4}
            y2={height - padY + 4}
            stroke="#00f0ff"
            strokeWidth="2"
          />
        )}
      </svg>
    </div>
  );
}

export default function ResultView({ analysis, audioUrl = null, demoMode = false, onBack, onDelete }) {
  const [copied, setCopied] = useState(false);
  const [generatingCard, setGeneratingCard] = useState(false);
  const [cardDone, setCardDone] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [playProgress, setPlayProgress] = useState(null);
  const audioRef = useRef(null);
  const checkoutUrl = buildTrackedCheckoutUrl();

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const theme = getVerdictTheme(analysis.lie_probability);
  const VerdictIcon = theme.icon;

  const radius = 58;
  const circumference = 2 * Math.PI * radius;
  const progress = (analysis.lie_probability / 100) * circumference;

  const metrics = analysis.metrics || {};
  const emotions = Array.isArray(metrics.emotions) ? metrics.emotions : [];
  const isNeural = metrics.analysis_engine === 'hybrid_neural';
  const baselineCmp = metrics.baseline_comparison || null;

  async function handleCardShare() {
    setGeneratingCard(true);
    try {
      await shareOrDownloadCard(analysis);
      setCardDone(true);
      setTimeout(() => setCardDone(false), 2400);
    } finally {
      setGeneratingCard(false);
    }
  }

  function toggleAudio() {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      el.play().catch(() => {});
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  }

  async function handleShare() {
    const text = [
      `🎙️ VoxTruth — Laudo Vocal`,
      `Amostra: ${analysis.title}`,
      `Veredito: ${analysis.verdict}`,
      `Probabilidade de Verdade: ${analysis.truth_probability}%`,
      `Probabilidade de Mentira: ${analysis.lie_probability}%`,
      `Estado Emocional: ${analysis.emotion}`,
      `Nível de Tensão: ${analysis.tension_score}/100`,
    ].join('\n');

    if (navigator.share) {
      try {
        await navigator.share({ title: 'VoxTruth — Resultado Vocal', text });
        return;
      } catch {
        // user canceled or unsupported
      }
    }

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  }

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white active:scale-95 transition"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Voltar
        </button>

        <div className="flex items-center gap-2">
          {!demoMode && (
            <>
              <button
                type="button"
                disabled={generatingCard}
                onClick={handleCardShare}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-3 py-2 text-xs font-bold text-slate-950 active:scale-95 transition disabled:opacity-60"
              >
                {generatingCard ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : cardDone ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <ImageIcon className="h-3.5 w-3.5" />
                )}
                {cardDone ? 'Pronto!' : 'Card Stories'}
              </button>

              <button
                type="button"
                onClick={handleShare}
                className="inline-flex items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-2 text-cyan-200 active:scale-95 transition"
                aria-label="Copiar texto"
              >
                {copied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
              </button>
            </>
          )}

          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(analysis.id)}
              className="inline-flex items-center justify-center rounded-xl border border-rose-500/25 bg-rose-500/10 p-2 text-rose-300 hover:bg-rose-500/20 active:scale-95 transition"
              aria-label="Excluir análise"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Hero Verdict Card */}
      <div className="panel-forensic rounded-3xl p-5 relative overflow-hidden">
        <div className="scanline-overlay absolute inset-0 opacity-30" />

        <div className="relative flex flex-col items-center text-center">
          <div className="flex items-center flex-wrap justify-center gap-1.5 mb-2">
            <span className="text-[11px] font-mono-tabular uppercase tracking-[0.16em] text-slate-500">
              {analysis.source_type === 'upload' ? 'Áudio Importado' : 'Captura ao Vivo'} · {Number(analysis.duration_sec || 0).toFixed(1)}s
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-mono-tabular uppercase tracking-wider ${
                isNeural
                  ? 'border-cyan-400/35 bg-cyan-500/12 text-cyan-200'
                  : 'border-slate-700 bg-slate-900/80 text-slate-400'
              }`}
            >
              <Cpu className="h-2.5 w-2.5" />
              {isNeural ? 'Neural SER + Meyda' : 'DSP Meyda'}
            </span>
          </div>
          <h2 className="font-display text-lg font-semibold text-white truncate max-w-full mb-4">
            {analysis.title}
          </h2>

          {/* Radial probability ring (value blurred in demoMode) */}
          <div className={`relative h-36 w-36 flex items-center justify-center mb-4 ${demoMode ? 'blur-md select-none pointer-events-none' : ''}`}>
            <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke="rgba(148, 163, 184, 0.14)"
                strokeWidth="10"
              />
              <circle
                cx="70"
                cy="70"
                r={radius}
                fill="none"
                stroke={theme.color}
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${progress} ${circumference}`}
                style={{ filter: `drop-shadow(0 0 8px ${theme.color}88)` }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className={`font-mono-tabular text-3xl font-bold ${theme.textClass}`}>
                {analysis.lie_probability}%
              </span>
              <span className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-400">
                Risco / Mentira
              </span>
            </div>
          </div>

          <div className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-mono-tabular font-semibold tracking-wider mb-4 ${theme.badgeClass} ${demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}`}>
            <VerdictIcon className="h-3.5 w-3.5" />
            {analysis.verdict}
          </div>

          {/* Truth vs Lie Split Bar */}
          <div className={`w-full space-y-1.5 ${demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}`}>
            <div className="flex justify-between text-[11px] font-mono-tabular">
              <span className="text-emerald-400">Verdade: {analysis.truth_probability}%</span>
              <span className="text-rose-400">Inconsistência: {analysis.lie_probability}%</span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-800/90 overflow-hidden flex">
              <div
                className="h-full bg-gradient-to-r from-cyan-400 to-emerald-500 transition-all duration-500"
                style={{ width: `${analysis.truth_probability}%` }}
              />
              <div
                className={`h-full bg-gradient-to-r ${theme.barClass} transition-all duration-500`}
                style={{ width: `${analysis.lie_probability}%` }}
              />
            </div>
          </div>

          {demoMode && (
            <div className="w-full mt-4 pt-4 border-t border-slate-800/80 space-y-2">
              <p className="text-xs text-slate-300 leading-relaxed flex items-center justify-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                <span>Assine o <strong className="text-cyan-200">VoxTruth</strong> para ver o resultado completo</span>
              </p>
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-3 text-xs font-bold text-slate-950 shadow-[0_6px_20px_-6px_rgba(0,240,255,0.5)] active:scale-[0.98] transition"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Desbloquear Resultado Agora
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          )}
        </div>
      </div>

      {/* Emotional State Card */}
      <div className="panel-forensic rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="h-4 w-4 text-cyan-400" />
            <h3 className="font-display text-sm font-semibold text-white">
              Estado Emocional Detectado
            </h3>
          </div>
          <span className={`rounded-full border border-cyan-500/30 bg-cyan-500/10 px-3 py-1 text-xs font-semibold text-cyan-200 ${demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}`}>
            {analysis.emotion}
          </span>
        </div>

        {emotions.length > 0 && (
          <div className={`grid grid-cols-2 gap-2.5 ${demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}`}>
            {emotions.map((em) => (
              <div key={em.label} className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-2.5">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-slate-300">{em.label}</span>
                  <span className="font-mono-tabular text-slate-400">{em.score}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400"
                    style={{ width: `${em.score}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}

        {demoMode && (
          <a
            href={checkoutUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/12 px-3 py-2.5 text-xs font-semibold text-cyan-200 active:scale-[0.98] transition"
          >
            <Lock className="h-3.5 w-3.5" />
            Assinar para ver emoções
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        )}
      </div>

      {/* Baseline comparison card when user calibrated a voice */}
      {baselineCmp && (
        <div className="panel-forensic rounded-3xl p-4 space-y-2.5 border border-cyan-500/25">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-cyan-400" />
            <h3 className="font-display text-sm font-semibold text-white">
              Comparação com "{baselineCmp.label}"
            </h3>
          </div>
          <div className={`grid grid-cols-3 gap-2 text-center text-[11px] ${demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}`}>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2">
              <div className="text-slate-400 text-[10px]">Pitch</div>
              <div className="font-mono-tabular font-bold text-white mt-0.5">
                {baselineCmp.semitone_shift > 0 ? '+' : ''}{baselineCmp.semitone_shift} st
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2">
              <div className="text-slate-400 text-[10px]">Tremor</div>
              <div className="font-mono-tabular font-bold text-white mt-0.5">
                {baselineCmp.tremor_delta > 0 ? '+' : ''}{baselineCmp.tremor_delta} pts
              </div>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-2">
              <div className="text-slate-400 text-[10px]">Tensão</div>
              <div className="font-mono-tabular font-bold text-white mt-0.5">
                {baselineCmp.tension_delta > 0 ? '+' : ''}{baselineCmp.tension_delta} pts
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Timeline Chart + Interactive Playback */}
      <div className="space-y-2.5">
        <div className={demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}>
          <TimelineChart timeline={analysis.timeline} color={theme.color} playProgress={playProgress} />
        </div>
        {audioUrl && (
          <div className="panel-forensic rounded-2xl p-3 flex items-center gap-3">
            <audio
              ref={audioRef}
              src={audioUrl}
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                if (el.duration > 0) setPlayProgress(el.currentTime / el.duration);
              }}
              onEnded={() => {
                setPlaying(false);
                setPlayProgress(null);
              }}
            />
            <button
              type="button"
              onClick={toggleAudio}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 active:scale-95 transition"
              aria-label={playing ? 'Pausar áudio' : 'Reproduzir áudio'}
            >
              {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 ml-0.5" />}
            </button>
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold text-white">Ouvir áudio com marcadores</div>
              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden mt-1.5">
                <div
                  className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-100"
                  style={{ width: `${Math.round((playProgress || 0) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Per-window neural emotional breakdown (when audio has multiple segments) */}
      {Array.isArray(metrics.neural_windows) && metrics.neural_windows.length > 1 && (
        <div className="panel-forensic rounded-3xl p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold text-white">
              Mapa Emocional por Trecho
            </h3>
            <span className="text-[10px] font-mono-tabular text-slate-500">
              {metrics.neural_windows.length} janelas
            </span>
          </div>
          <div className={`space-y-1.5 ${demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}`}>
            {metrics.neural_windows.map((w, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-800/80 bg-slate-950/60 px-3 py-2 text-[11px]"
              >
                <span className="font-mono-tabular text-slate-400 shrink-0">
                  {Number(w.startSec).toFixed(0)}s–{Number(w.endSec).toFixed(0)}s
                </span>
                <span className="text-slate-200 font-medium truncate flex-1 text-center">
                  {w.dominantLabel}
                </span>
                <span
                  className={`font-mono-tabular font-semibold shrink-0 ${
                    w.stress >= 65
                      ? 'text-rose-400'
                      : w.stress >= 42
                        ? 'text-amber-400'
                        : 'text-emerald-400'
                  }`}
                >
                  {w.stress}%
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Forensic Telemetry Grid (eGeMAPS-inspired descriptors) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="panel-forensic rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
            <Waves className="h-3.5 w-3.5 text-cyan-400" />
            Micro-Tremor
          </div>
          <div className={demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}>
            <div className="font-mono-tabular text-xl font-bold text-white">
              {metrics.micro_tremor ?? 0}<span className="text-xs text-slate-500 ml-0.5">/100</span>
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              Shimmer: {metrics.shimmer_pct ?? '—'}%
            </div>
          </div>
        </div>

        <div className="panel-forensic rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
            <Activity className="h-3.5 w-3.5 text-amber-400" />
            Jitter (Pitch)
          </div>
          <div className={demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}>
            <div className="font-mono-tabular text-xl font-bold text-white">
              {metrics.jitter_pct ?? 0}<span className="text-xs text-slate-500 ml-0.5">%</span>
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              HNR: {metrics.hnr_db ?? '—'} dB
            </div>
          </div>
        </div>

        <div className="panel-forensic rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
            <PauseCircle className="h-3.5 w-3.5 text-emerald-400" />
            Pausas
          </div>
          <div className={demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}>
            <div className="font-mono-tabular text-xl font-bold text-white">
              {metrics.pause_ratio_pct ?? 0}<span className="text-xs text-slate-500 ml-0.5">%</span>
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              {metrics.pause_bursts ?? 0} hesitação(ões)
            </div>
          </div>
        </div>

        <div className="panel-forensic rounded-2xl p-3.5">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400 mb-1">
            <Gauge className="h-3.5 w-3.5 text-rose-400" />
            Frequência Média
          </div>
          <div className={demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}>
            <div className="font-mono-tabular text-xl font-bold text-white">
              {metrics.pitch_mean_hz ?? 0}<span className="text-xs text-slate-500 ml-0.5">Hz</span>
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5">
              {metrics.pitch_std_semitones !== undefined
                ? `±${metrics.pitch_std_semitones} semitons`
                : `Variação ±${metrics.pitch_std_hz ?? 0} Hz`}
            </div>
          </div>
        </div>
      </div>

      {/* Insights */}
      {Array.isArray(analysis.insights) && analysis.insights.length > 0 && (
        <div className="panel-forensic rounded-3xl p-4 space-y-2.5">
          <h3 className="font-display text-sm font-semibold text-white">
            Observações Acústicas
          </h3>
          <ul className={`space-y-2 ${demoMode ? 'blur-[6px] select-none pointer-events-none' : ''}`}>
            {analysis.insights.map((line, i) => (
              <li key={i} className="flex items-start gap-2.5 text-xs text-slate-300 leading-relaxed">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-400" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          {demoMode && (
            <a
              href={checkoutUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-3 text-xs font-bold text-slate-950 active:scale-[0.98] transition"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Assinar para Liberar Todas as Análises
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      )}

      {/* Results & Emotions Legend */}
      <div className="panel-forensic rounded-3xl p-4 space-y-3.5">
        <h3 className="font-display text-sm font-semibold text-white">
          Legenda dos Resultados
        </h3>

        <div className="space-y-2">
          <div className="flex items-start gap-2.5 text-[11px] leading-snug">
            <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400" />
            <div>
              <span className="font-semibold text-emerald-300">Verdade Provável (0% – 39%): </span>
              <span className="text-slate-400">Voz estável, poucos micro-tremores, pitch firme e tom emocional equilibrado.</span>
            </div>
          </div>
          <div className="flex items-start gap-2.5 text-[11px] leading-snug">
            <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-amber-400" />
            <div>
              <span className="font-semibold text-amber-300">Indício de Tensão (40% – 55%): </span>
              <span className="text-slate-400">Oscilação moderada de pitch, pausas ou leve alteração emocional na fala.</span>
            </div>
          </div>
          <div className="flex items-start gap-2.5 text-[11px] leading-snug">
            <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-orange-400" />
            <div>
              <span className="font-semibold text-orange-300">Inconsistência Elevada (56% – 71%): </span>
              <span className="text-slate-400">Combinação de hesitações, variação vocal acentuada e sinais de desconforto.</span>
            </div>
          </div>
          <div className="flex items-start gap-2.5 text-[11px] leading-snug">
            <span className="mt-0.5 h-2.5 w-2.5 shrink-0 rounded-full bg-rose-500" />
            <div>
              <span className="font-semibold text-rose-300">Provável Mentira (72% – 100%): </span>
              <span className="text-slate-400">Pico forte de estresse vocal, micro-tremores e tensão emocional simultânea.</span>
            </div>
          </div>
        </div>

        <div className="pt-2.5 border-t border-slate-800/80 space-y-2">
          <p className="text-[10px] font-mono-tabular uppercase tracking-wider text-slate-500">
            Estados Emocionais (IA Neural SER)
          </p>
          <div className="grid grid-cols-1 gap-1.5 text-[11px] text-slate-400 leading-snug">
            <div><strong className="text-slate-200">Calmo / Neutro:</strong> fala natural, controlada e sem picos de estresse.</div>
            <div><strong className="text-slate-200">Feliz / Positivo:</strong> tom leve, aberto e energético.</div>
            <div><strong className="text-slate-200">Surpreso:</strong> reação rápida ou mudança brusca de entonação.</div>
            <div><strong className="text-slate-200">Raiva / Tenso:</strong> entonação rígida, irritação ou pressão vocal elevada.</div>
            <div><strong className="text-slate-200">Desconforto / Chateado:</strong> sinal de incômodo, reclamação ou postura fechada.</div>
            <div><strong className="text-slate-200">Ansioso / Receio:</strong> voz apressada, incerta ou com leve instabilidade.</div>
            <div><strong className="text-slate-200">Abatido / Cansado:</strong> baixa energia, cansaço ou desânimo (peso mínimo no risco de mentira).</div>
          </div>
        </div>
      </div>

      {/* Entertainment Disclaimer */}
      <div className="flex items-start gap-2 rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3 text-[11px] text-slate-500 leading-relaxed">
        <Info className="h-4 w-4 shrink-0 text-slate-400 mt-0.5" />
        <span>
          Análise baseada em marcadores acústicos (estresse vocal, micro-tremores, jitter e pausas) para fins de entretenimento e curiosidade. Não constitui laudo pericial oficial.
        </span>
      </div>
    </div>
  );
}

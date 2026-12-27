import React from 'react';
import { X, ArrowRight, Trophy } from 'lucide-react';

function metricVal(item, key, suffix = '') {
  const v = item?.metrics?.[key];
  if (v === undefined || v === null || v === '') return '—';
  return `${v}${suffix}`;
}

export default function CompareModal({ first, second, onClose }) {
  if (!first || !second) return null;

  const higher = first.lie_probability >= second.lie_probability ? first : second;
  const diff = Math.abs((first.lie_probability || 0) - (second.lie_probability || 0));

  const rows = [
    { label: 'Risco / Mentira', a: `${first.lie_probability}%`, b: `${second.lie_probability}%`, numA: first.lie_probability, numB: second.lie_probability, higherBad: true },
    { label: 'Verdade', a: `${first.truth_probability}%`, b: `${second.truth_probability}%`, numA: first.truth_probability, numB: second.truth_probability, higherBad: false },
    { label: 'Nível de Tensão', a: `${first.tension_score}/100`, b: `${second.tension_score}/100`, numA: first.tension_score, numB: second.tension_score, higherBad: true },
    { label: 'Emoção', a: first.emotion, b: second.emotion },
    { label: 'Micro-Tremor', a: metricVal(first, 'micro_tremor'), b: metricVal(second, 'micro_tremor'), numA: first.metrics?.micro_tremor, numB: second.metrics?.micro_tremor, higherBad: true },
    { label: 'Jitter', a: metricVal(first, 'jitter_pct', '%'), b: metricVal(second, 'jitter_pct', '%'), numA: first.metrics?.jitter_pct, numB: second.metrics?.jitter_pct, higherBad: true },
    { label: 'Shimmer', a: metricVal(first, 'shimmer_pct', '%'), b: metricVal(second, 'shimmer_pct', '%'), numA: first.metrics?.shimmer_pct, numB: second.metrics?.shimmer_pct, higherBad: true },
    { label: 'HNR', a: metricVal(first, 'hnr_db', ' dB'), b: metricVal(second, 'hnr_db', ' dB'), numA: first.metrics?.hnr_db, numB: second.metrics?.hnr_db, higherBad: false },
    { label: 'Pausas', a: metricVal(first, 'pause_ratio_pct', '%'), b: metricVal(second, 'pause_ratio_pct', '%') },
    { label: 'Pitch Médio', a: metricVal(first, 'pitch_mean_hz', ' Hz'), b: metricVal(second, 'pitch_mean_hz', ' Hz') },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/80 backdrop-blur-sm p-3">
      <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl border border-cyan-500/30 bg-[#0a1018] p-5 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-white">
              Comparador Vocal
            </h3>
            <p className="text-[11px] text-slate-400">
              Análise lado a lado de duas gravações
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Fechar comparador"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Summary banner */}
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 flex items-start gap-2.5">
          <Trophy className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="text-xs text-amber-100 leading-snug">
            <strong className="text-amber-300">{higher.title}</strong> apresentou maior inconsistência vocal
            {diff > 0 ? ` (+${diff} pontos percentuais).` : ' (empate técnico).'}
          </div>
        </div>

        {/* Titles */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center text-[11px] font-semibold">
          <div className="rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-2 py-2 text-cyan-200 truncate">
            {first.title}
          </div>
          <ArrowRight className="h-3.5 w-3.5 text-slate-500" />
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-2 py-2 text-emerald-200 truncate">
            {second.title}
          </div>
        </div>

        {/* Comparison rows */}
        <div className="space-y-1.5">
          {rows.map((row) => {
            const hasNums = typeof row.numA === 'number' && typeof row.numB === 'number' && row.numA !== row.numB;
            const aWarn = hasNums && (row.higherBad ? row.numA > row.numB : row.numA < row.numB);
            const bWarn = hasNums && (row.higherBad ? row.numB > row.numA : row.numB < row.numA);

            return (
              <div
                key={row.label}
                className="grid grid-cols-3 items-center gap-2 rounded-xl border border-slate-800/80 bg-slate-950/70 px-3 py-2 text-[11px]"
              >
                <span className={`font-mono-tabular font-semibold truncate ${aWarn ? 'text-rose-300' : 'text-slate-100'}`}>
                  {row.a}
                </span>
                <span className="text-[10px] text-slate-500 text-center uppercase tracking-wider">
                  {row.label}
                </span>
                <span className={`font-mono-tabular font-semibold text-right truncate ${bWarn ? 'text-rose-300' : 'text-slate-100'}`}>
                  {row.b}
                </span>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-2xl bg-slate-800 hover:bg-slate-700 py-3 text-xs font-semibold text-white transition"
        >
          Fechar Comparação
        </button>
      </div>
    </div>
  );
}

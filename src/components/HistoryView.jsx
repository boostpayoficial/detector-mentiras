import React, { useState } from 'react';
import {
  Search,
  Mic,
  Upload,
  ChevronRight,
  Clock,
  Inbox,
  RefreshCw,
} from 'lucide-react';
import ResultView from './ResultView.jsx';

function formatDate(iso) {
  if (!iso) return '';
  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(iso)
    ? `${iso.replace(' ', 'T')}Z`
    : iso;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getBadgeStyle(lieProb) {
  if (lieProb >= 72) return 'text-rose-300 bg-rose-500/15 border-rose-500/30';
  if (lieProb >= 56) return 'text-orange-300 bg-orange-500/15 border-orange-500/30';
  if (lieProb >= 40) return 'text-amber-300 bg-amber-500/15 border-amber-500/30';
  return 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30';
}

export default function HistoryView({ items, loading, onRefresh, onDelete }) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(null);

  if (selected) {
    return (
      <ResultView
        analysis={selected}
        onBack={() => setSelected(null)}
        onDelete={async (id) => {
          await onDelete(id);
          setSelected(null);
        }}
      />
    );
  }

  const filtered = items.filter((item) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      item.title?.toLowerCase().includes(q) ||
      item.verdict?.toLowerCase().includes(q) ||
      item.emotion?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4 pb-6">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar análise, emoção ou veredito..."
            className="w-full rounded-2xl border border-slate-800/90 bg-slate-950/75 pl-10 pr-4 py-3 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/60"
          />
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-slate-800/90 bg-slate-950/75 text-slate-300 hover:text-cyan-300 active:scale-95 transition"
          aria-label="Atualizar histórico"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="panel-forensic rounded-3xl p-8 text-center flex flex-col items-center gap-2.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 border border-slate-800 text-slate-500">
            <Inbox className="h-6 w-6" />
          </div>
          <p className="font-display text-sm font-semibold text-white">
            {query ? 'Nenhum resultado encontrado' : 'Nenhuma análise ainda'}
          </p>
          <p className="text-xs text-slate-400 max-w-xs">
            Suas gravações e áudios analisados ficarão salvos aqui, isolados exclusivamente na sua conta.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelected(item)}
              className="w-full text-left panel-forensic rounded-2xl p-3.5 flex items-center gap-3 active:scale-[0.99] transition"
            >
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-800 bg-slate-950/80 text-cyan-400">
                {item.source_type === 'upload' ? (
                  <Upload className="h-4.5 w-4.5" />
                ) : (
                  <Mic className="h-4.5 w-4.5" />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white truncate">
                    {item.title}
                  </p>
                  <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-mono-tabular font-semibold ${getBadgeStyle(item.lie_probability)}`}>
                    {item.lie_probability}%
                  </span>
                </div>
                <div className="flex items-center gap-2 text-[11px] text-slate-400 mt-1">
                  <span className="truncate">{item.verdict}</span>
                  <span>·</span>
                  <span className="text-cyan-300/90 shrink-0">{item.emotion}</span>
                </div>
                <div className="flex items-center gap-1 text-[10px] font-mono-tabular text-slate-500 mt-1">
                  <Clock className="h-3 w-3" />
                  <span>{formatDate(item.created_at)}</span>
                  <span className="mx-1">·</span>
                  <span>{Number(item.duration_sec || 0).toFixed(1)}s</span>
                </div>
              </div>

              <ChevronRight className="h-4 w-4 shrink-0 text-slate-600" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

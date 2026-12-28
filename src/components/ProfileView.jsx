import React from 'react';
import {
  LogOut,
  ShieldCheck,
  Calendar,
  Download,
  Mail,
  Phone,
  Lock,
  Info,
  Crown,
  ExternalLink,
  Sparkles,
} from 'lucide-react';

import { buildTrackedCheckoutUrl } from '../utils/checkoutUrl.js';

function formatExpiration(user) {
  if (user.plan_period === 'lifetime' || !user.expires_at) {
    return 'Acesso Vitalício (sem vencimento)';
  }
  const d = new Date(user.expires_at);
  if (Number.isNaN(d.getTime())) return user.expires_at;
  return d.toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

export default function ProfileView({ user, analysesCount, installPrompt, onInstallPwa, onLogout }) {
  return (
    <div className="space-y-4 pb-6">
      <div className="panel-forensic rounded-3xl p-5 flex items-center gap-4">
        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500/25 to-emerald-500/20 border border-cyan-400/35 text-cyan-200 font-display text-xl font-bold">
          {(user.name || user.email || 'U').charAt(0).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="font-display text-base font-semibold text-white truncate">
              {user.name || 'Assinante'}
            </h2>
            {user.role === 'admin' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                <Crown className="h-3 w-3" />
                Admin
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 truncate mt-0.5">{user.email}</p>
        </div>
      </div>

      {/* Subscription card */}
      <div className="panel-forensic rounded-3xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Assinatura Ativa
          </span>
          <span className="rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
            {user.plan_label || 'Vitalício'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3">
            <div className="flex items-center gap-1.5 text-slate-400 text-[11px] mb-1">
              <Calendar className="h-3.5 w-3.5 text-cyan-400" />
              Vencimento
            </div>
            <div className="font-medium text-slate-100 leading-snug">
              {formatExpiration(user)}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3">
            <div className="text-slate-400 text-[11px] mb-1">Análises Salvas</div>
            <div className="font-mono-tabular text-lg font-bold text-white">
              {analysesCount}
            </div>
          </div>
        </div>
      </div>

      {/* Renewal / Lifetime Upgrade CTA for non-lifetime users */}
      {user.role !== 'admin' && user.plan_period !== 'lifetime' && (
        <div className="relative rounded-3xl border border-cyan-400/40 bg-gradient-to-br from-cyan-500/15 via-[#0b131f] to-emerald-500/12 p-4 space-y-3 overflow-hidden">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 border border-cyan-400/35 text-cyan-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="font-display text-sm font-bold text-white">
                Renovar ou Migrar para Vitalício
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
                Garanta acesso contínuo ou mude para o plano vitalício sem preocupações com vencimento.
              </p>
            </div>
          </div>
          <a
            href={buildTrackedCheckoutUrl()}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-3 text-xs font-bold text-slate-950 shadow-[0_6px_20px_-6px_rgba(0,240,255,0.5)] active:scale-[0.98] transition"
          >
            Ver Planos / Renovar Agora
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      )}

      {/* Account details */}
      <div className="panel-forensic rounded-3xl p-4 space-y-2.5 text-xs">
        <div className="flex items-center gap-2.5 text-slate-300">
          <Mail className="h-4 w-4 text-slate-500" />
          <span className="truncate">{user.email}</span>
        </div>
        {user.phone && (
          <div className="flex items-center gap-2.5 text-slate-300">
            <Phone className="h-4 w-4 text-slate-500" />
            <span>{user.phone}</span>
          </div>
        )}
        <div className="flex items-center gap-2.5 text-emerald-300/90 pt-1">
          <Lock className="h-4 w-4 text-emerald-400" />
          <span>Conta isolada — seus áudios e resultados nunca são compartilhados.</span>
        </div>
      </div>

      {/* Install PWA button when available */}
      {installPrompt && (
        <button
          type="button"
          onClick={onInstallPwa}
          className="w-full flex items-center justify-center gap-2 rounded-2xl border border-cyan-400/35 bg-cyan-500/12 px-4 py-3.5 text-sm font-semibold text-cyan-200 active:scale-[0.98] transition"
        >
          <Download className="h-4 w-4" />
          Instalar Aplicativo no Celular
        </button>
      )}

      {/* Disclaimer */}
      <div className="flex items-start gap-2 rounded-2xl border border-slate-800/80 bg-slate-950/60 p-3.5 text-[11px] text-slate-500 leading-relaxed">
        <Info className="h-4 w-4 shrink-0 text-slate-400 mt-0.5" />
        <span>
          O VoxTruth utiliza Web Audio API e Meyda no navegador para medir estresse vocal, micro-tremores, jitter e pausas com finalidade de entretenimento.
        </span>
      </div>

      <button
        type="button"
        onClick={onLogout}
        className="w-full flex items-center justify-center gap-2 rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3.5 text-sm font-semibold text-rose-300 hover:bg-rose-500/15 active:scale-[0.98] transition"
      >
        <LogOut className="h-4 w-4" />
        Sair da Conta
      </button>
    </div>
  );
}

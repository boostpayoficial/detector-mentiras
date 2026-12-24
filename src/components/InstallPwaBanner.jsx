import React, { useState } from 'react';
import { Download, X, Share, PlusSquare } from 'lucide-react';
import Logo from './Logo.jsx';

export default function InstallPwaBanner({ installPrompt, isIos, onInstall, onDismiss }) {
  const [showIosSteps, setShowIosSteps] = useState(false);

  return (
    <div className="mb-4 relative rounded-2xl border border-cyan-400/35 bg-gradient-to-r from-cyan-500/14 via-[#0b131f] to-emerald-500/12 p-3.5 shadow-[0_10px_30px_-14px_rgba(0,240,255,0.45)] overflow-hidden">
      <div className="scanline-overlay absolute inset-0 opacity-25" />

      <div className="relative flex items-center gap-3">
        <Logo size={42} showRing />

        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold text-white leading-tight">
            Instale o VoxTruth
          </p>
          <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
            {isIos
              ? 'Tenha acesso rápido direto na tela inicial'
              : 'Use como app nativo na tela inicial do celular'}
          </p>
        </div>

        <button
          type="button"
          onClick={installPrompt ? onInstall : () => setShowIosSteps((v) => !v)}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-3 py-2 text-xs font-bold text-slate-950 shadow-[0_4px_16px_-4px_rgba(0,240,255,0.55)] active:scale-95 transition"
        >
          {isIos && !installPrompt ? (
            <>
              <Share className="h-3.5 w-3.5" />
              Como instalar
            </>
          ) : (
            <>
              <Download className="h-3.5 w-3.5" />
              Instalar
            </>
          )}
        </button>

        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-800/80 hover:text-white transition"
          aria-label="Fechar banner de instalação"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {isIos && !installPrompt && showIosSteps && (
        <div className="relative mt-3 pt-3 border-t border-slate-700/60 flex items-center justify-between gap-3 text-[11px] text-slate-200">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-cyan-500/20 text-cyan-300 font-bold text-[10px]">
              1
            </span>
            <span className="inline-flex items-center gap-1">
              Toque em <Share className="h-3.5 w-3.5 text-cyan-300" /> Compartilhar
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-flex h-5 w-5 items-center justify-center rounded-md bg-emerald-500/20 text-emerald-300 font-bold text-[10px]">
              2
            </span>
            <span className="inline-flex items-center gap-1">
              <PlusSquare className="h-3.5 w-3.5 text-emerald-300" /> Tela de Início
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

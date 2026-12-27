import React from 'react';
import {
  Download,
  Share,
  PlusSquare,
  Smartphone,
  MoreVertical,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react';
import Logo from './Logo.jsx';

export default function InstallGateScreen({ installPrompt, isIos, onInstall }) {
  return (
    <div className="min-h-dvh flex flex-col justify-between px-5 py-8 safe-top safe-bottom">
      {/* Top tactical status bar */}
      <div className="flex items-center justify-between text-[11px] font-mono-tabular uppercase tracking-widest text-slate-500 max-w-md w-full mx-auto">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-cyan-400 shadow-[0_0_8px_#00f0ff]" />
          Instalação Obrigatória
        </span>
        <span className="text-cyan-400/80">PWA Mobile</span>
      </div>

      {/* Main install gate card */}
      <div className="w-full max-w-md mx-auto my-auto py-6">
        <div className="flex flex-col items-center text-center mb-6">
          <Logo size={82} showRing className="mb-4" />
          <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/25 bg-cyan-500/10 px-3 py-1 text-[10px] font-mono-tabular uppercase tracking-[0.18em] text-cyan-300 mb-3">
            <Smartphone className="h-3 w-3" />
            App Exclusivo na Tela Inicial
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            Instale o VoxTruth
          </h1>
          <p className="text-sm text-slate-400 mt-1.5 max-w-xs leading-relaxed">
            Para acessar sua conta e usar o detector vocal com máximo desempenho, instale o app no seu celular.
          </p>
        </div>

        <div className="panel-forensic rounded-3xl p-5 relative overflow-hidden space-y-4">
          <div className="scanline-overlay absolute inset-0 opacity-35" />

          {isIos ? (
            <div className="relative space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-white">
                  Como instalar no iPhone (iOS)
                </h2>
                <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-mono-tabular text-cyan-200">
                  Safari
                </span>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-xs font-bold text-cyan-300">
                    1
                  </span>
                  <div className="text-xs text-slate-200 leading-relaxed">
                    Toque no botão <strong className="text-cyan-300 inline-flex items-center gap-1 align-middle"><Share className="h-3.5 w-3.5 inline" /> Compartilhar</strong> na barra inferior do Safari.
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-xs font-bold text-emerald-300">
                    2
                  </span>
                  <div className="text-xs text-slate-200 leading-relaxed">
                    Role para baixo e toque em <strong className="text-emerald-300 inline-flex items-center gap-1 align-middle"><PlusSquare className="h-3.5 w-3.5 inline" /> Adicionar à Tela de Início</strong>.
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-xs font-bold text-cyan-300">
                    3
                  </span>
                  <div className="text-xs text-slate-200 leading-relaxed">
                    Toque em <strong className="text-white">Adicionar</strong> e abra o <strong className="text-cyan-200">VoxTruth</strong> pelo novo ícone na tela inicial para fazer login.
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5 text-[11px] text-amber-100 leading-snug">
                <ExternalLink className="h-4 w-4 shrink-0 text-amber-400" />
                <span>Se estiver no navegador interno do Instagram/WhatsApp, abra este link no <strong>Safari</strong>.</span>
              </div>
            </div>
          ) : (
            <div className="relative space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-bold text-white">
                  Instalar no Android
                </h2>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-mono-tabular text-emerald-200">
                  Obrigatório
                </span>
              </div>

              {installPrompt ? (
                <div className="relative">
                  <span className="pointer-events-none absolute inset-0 rounded-2xl bg-cyan-400/35 animate-pulse-ring" />
                  <button
                    type="button"
                    onClick={onInstall}
                    className="relative z-10 w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 via-sky-400 to-emerald-400 px-5 py-4 text-sm font-bold text-slate-950 shadow-[0_8px_28px_-6px_rgba(0,240,255,0.6)] active:scale-[0.98] transition"
                  >
                    <Download className="h-5 w-5" />
                    Instalar Aplicativo Agora
                  </button>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-xs font-bold text-cyan-300">
                      1
                    </span>
                    <div className="text-xs text-slate-200 leading-relaxed">
                      Toque no menu <strong className="text-cyan-300 inline-flex items-center gap-0.5 align-middle"><MoreVertical className="h-3.5 w-3.5 inline" /> três pontinhos</strong> no canto superior do navegador.
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-xs font-bold text-emerald-300">
                      2
                    </span>
                    <div className="text-xs text-slate-200 leading-relaxed">
                      Toque em <strong className="text-emerald-300">Instalar aplicativo</strong> ou <strong className="text-white">Adicionar à tela inicial</strong>.
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-2xl border border-slate-800/90 bg-slate-950/75 p-3">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-cyan-500/20 text-xs font-bold text-cyan-300">
                      3
                    </span>
                    <div className="text-xs text-slate-200 leading-relaxed">
                      Abra o <strong className="text-cyan-200">VoxTruth</strong> pelo ícone instalado na tela inicial para liberar o login.
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 rounded-2xl border border-slate-800/80 bg-slate-950/60 px-3.5 py-2.5 text-[11px] text-slate-400">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>Instalação leve, rápida e segura — libera o login automaticamente ao abrir pelo app.</span>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="text-center text-[10px] font-mono-tabular uppercase tracking-[0.18em] text-slate-600">
        VoxTruth Acoustic Forensics v1.0
      </div>
    </div>
  );
}

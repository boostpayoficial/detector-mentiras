import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  X,
  AudioWaveform,
  SlidersHorizontal,
  History,
  User,
  Shield,
  Sparkles,
  Check,
} from 'lucide-react';

function buildSteps(isAdmin) {
  const steps = [
    {
      tab: 'scanner',
      position: 'center',
      icon: Sparkles,
      badge: 'Boas-vindas',
      title: 'Bem-vindo ao VoxTruth!',
      description:
        'Em menos de 30 segundos, veja como usar o detector vocal com IA neural (Wav2Vec2 SER) e análise acústica eGeMAPS direto no seu celular.',
    },
    {
      tab: 'scanner',
      position: 'bottom',
      icon: AudioWaveform,
      badge: 'Aba Scanner',
      title: 'Gravar, WhatsApp ou Sessão P&R',
      description:
        'Grave a voz ao vivo, envie qualquer áudio do WhatsApp (.ogg, .mp3, .m4a) ou abra a Sessão P&R para fazer perguntas em sequência e gerar o ranking de tensão.',
    },
    {
      tab: 'scanner',
      position: 'center',
      icon: SlidersHorizontal,
      badge: 'Dica de Precisão',
      title: 'Calibração de Voz (5s)',
      description:
        'Toque em "Calibrar" para salvar 5 segundos de fala neutra de uma pessoa. Depois, selecione a linha de base para comparar desvios contra a própria voz dela.',
    },
    {
      tab: 'history',
      position: 'bottom',
      icon: History,
      badge: 'Aba Histórico',
      title: 'Histórico Privado & Comparador',
      description:
        'Todas as suas análises ficam isoladas apenas na sua conta. Use o botão "Comparar 2 áudios" para ver duas gravações lado a lado e também gere Cards para Stories.',
    },
    ...(isAdmin
      ? [
          {
            tab: 'admin',
            position: 'bottom',
            icon: Shield,
            badge: 'Aba Admin',
            title: 'Painel de Administração',
            description:
              'Aqui você gerencia todos os assinantes, edita planos/vencimentos, redefine senhas, acompanha logs do webhook e pode testar este tutorial quando quiser.',
          },
        ]
      : []),
    {
      tab: 'profile',
      position: 'bottom',
      icon: User,
      badge: 'Aba Perfil',
      title: 'Sua Assinatura & Conta',
      description:
        'Confira seu plano ativo, vencimento, status da conta e opções para renovar ou migrar para o plano Vitalício. Tudo pronto para começar!',
    },
  ];
  return steps;
}

export default function OnboardingTour({ isAdmin, onNavigateTab, onFinish }) {
  const steps = buildSteps(isAdmin);
  const [stepIndex, setStepIndex] = useState(0);
  const current = steps[stepIndex];
  const Icon = current.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  useEffect(() => {
    if (onNavigateTab && current?.tab) {
      onNavigateTab(current.tab);
    }
  }, [current?.tab, onNavigateTab]);

  function handleNext() {
    if (isLast) {
      onFinish();
    } else {
      setStepIndex((i) => Math.min(steps.length - 1, i + 1));
    }
  }

  function handlePrev() {
    setStepIndex((i) => Math.max(0, i - 1));
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-end bg-black/58 backdrop-blur-[2px] px-4 pb-24 safe-bottom">
      <div
        className={`w-full max-w-md mx-auto ${
          current.position === 'center' ? 'my-auto' : 'mb-2'
        }`}
      >
        <div className="relative rounded-3xl border border-cyan-400/45 bg-[#0a121d]/97 p-5 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.9),0_0_32px_-10px_rgba(0,240,255,0.45)] space-y-4 overflow-hidden">
          <div className="scanline-overlay absolute inset-0 opacity-25" />

          {/* Header */}
          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500/25 to-emerald-500/20 border border-cyan-400/40 text-cyan-200">
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <span className="inline-block rounded-full border border-cyan-400/30 bg-cyan-500/12 px-2 py-0.5 text-[10px] font-mono-tabular uppercase tracking-wider text-cyan-300">
                  {current.badge} · {stepIndex + 1}/{steps.length}
                </span>
                <h3 className="font-display text-base font-bold text-white mt-1 leading-tight">
                  {current.title}
                </h3>
              </div>
            </div>

            <button
              type="button"
              onClick={onFinish}
              className="shrink-0 rounded-xl p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
              aria-label="Pular tutorial"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Body */}
          <p className="relative text-xs text-slate-300 leading-relaxed">
            {current.description}
          </p>

          {/* Progress dots */}
          <div className="relative flex items-center justify-center gap-1.5 pt-0.5">
            {steps.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setStepIndex(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex
                    ? 'w-6 bg-cyan-400 shadow-[0_0_8px_#00f0ff]'
                    : 'w-1.5 bg-slate-700 hover:bg-slate-500'
                }`}
                aria-label={`Ir para etapa ${idx + 1}`}
              />
            ))}
          </div>

          {/* Actions */}
          <div className="relative flex items-center gap-2 pt-1">
            {!isFirst ? (
              <button
                type="button"
                onClick={handlePrev}
                className="inline-flex items-center justify-center gap-1 rounded-2xl border border-slate-700 bg-slate-900 px-3.5 py-3 text-xs font-semibold text-slate-200 active:scale-95 transition"
              >
                <ChevronLeft className="h-4 w-4" />
                Anterior
              </button>
            ) : (
              <button
                type="button"
                onClick={onFinish}
                className="rounded-2xl border border-slate-800 bg-slate-950/70 px-3.5 py-3 text-xs font-medium text-slate-400 hover:text-slate-200 active:scale-95 transition"
              >
                Pular
              </button>
            )}

            <button
              type="button"
              onClick={handleNext}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-3 text-xs font-bold text-slate-950 shadow-[0_6px_20px_-6px_rgba(0,240,255,0.5)] active:scale-[0.98] transition"
            >
              {isLast ? (
                <>
                  <Check className="h-4 w-4" />
                  Começar a Usar
                </>
              ) : (
                <>
                  Próximo
                  <ChevronRight className="h-4 w-4" />
                </>
              )}
            </button>
          </div>
        </div>

        {/* Downward pointer toward bottom nav bar on menu steps */}
        {current.position === 'bottom' && (
          <div className="flex justify-center pt-2">
            <div className="h-3 w-3 rotate-45 border-r-2 border-b-2 border-cyan-400/70 bg-[#0a121d]" />
          </div>
        )}
      </div>
    </div>
  );
}

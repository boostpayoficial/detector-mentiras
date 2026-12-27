import React, { useCallback, useEffect, useState } from 'react';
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
  return [
    {
      tab: 'scanner',
      target: null,
      icon: Sparkles,
      badge: 'Boas-vindas',
      title: 'Bem-vindo ao VoxTruth!',
      description:
        'Em menos de 30 segundos, veja onde ficam as principais funções do detector vocal com IA neural (Wav2Vec2 SER) e análise acústica eGeMAPS.',
    },
    {
      tab: 'scanner',
      target: '[data-tour="mode-switch"]',
      icon: AudioWaveform,
      badge: 'Modos de Análise',
      title: 'Gravar, WhatsApp ou Sessão P&R',
      description:
        'Grave a voz ao vivo, envie qualquer áudio do WhatsApp (.ogg, .mp3, .m4a) ou abra a Sessão P&R para fazer perguntas em sequência e gerar o ranking de tensão.',
    },
    {
      tab: 'scanner',
      target: '[data-tour="baseline-bar"]',
      icon: SlidersHorizontal,
      badge: 'Dica de Precisão',
      title: 'Calibração de Voz (5s)',
      description:
        'Toque em "Calibrar" para salvar 5 segundos de fala neutra de uma pessoa. Depois, selecione a linha de base para comparar desvios contra a própria voz dela.',
    },
    {
      tab: 'history',
      target: '[data-tour="nav-history"]',
      icon: History,
      badge: 'Menu Histórico',
      title: 'Histórico Privado & Comparador',
      description:
        'Todas as suas análises ficam isoladas na sua conta. Use "Comparar 2 áudios" para analisar lado a lado e gere Cards prontos para Stories.',
    },
    ...(isAdmin
      ? [
          {
            tab: 'admin',
            target: '[data-tour="nav-admin"]',
            icon: Shield,
            badge: 'Menu Admin',
            title: 'Painel de Administração',
            description:
              'Aqui você gerencia todos os assinantes, edita planos/vencimentos, redefine senhas, acompanha webhooks e pode testar este tutorial quando quiser.',
          },
        ]
      : []),
    {
      tab: 'profile',
      target: '[data-tour="nav-profile"]',
      icon: User,
      badge: 'Menu Perfil',
      title: 'Sua Assinatura & Conta',
      description:
        'Confira seu plano ativo, vencimento, status da conta e opções para renovar ou migrar para o plano Vitalício. Tudo pronto para começar!',
    },
  ];
}

export default function OnboardingTour({ isAdmin, onNavigateTab, onFinish }) {
  const steps = buildSteps(isAdmin);
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState(null);

  const current = steps[stepIndex];
  const Icon = current.icon;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  const measureTarget = useCallback(() => {
    if (!current?.target) {
      setRect(null);
      return;
    }
    const el = document.querySelector(current.target);
    if (!el) {
      setRect(null);
      return;
    }
    const r = el.getBoundingClientRect();
    const pad = 6;
    setRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: Math.min(window.innerWidth - 8, r.width + pad * 2),
      height: r.height + pad * 2,
      centerY: r.top + r.height / 2,
    });
  }, [current?.target]);

  useEffect(() => {
    if (onNavigateTab && current?.tab) {
      onNavigateTab(current.tab);
    }

    // Wait briefly for the newly switched tab to render before measuring target
    const t1 = setTimeout(() => {
      if (current?.target) {
        const el = document.querySelector(current.target);
        if (el && !current.target.includes('nav-')) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
      measureTarget();
    }, 90);
    const t2 = setTimeout(measureTarget, 320);

    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [current?.tab, current?.target, onNavigateTab, measureTarget]);

  function handleNext() {
    if (isLast) onFinish();
    else setStepIndex((i) => Math.min(steps.length - 1, i + 1));
  }

  function handlePrev() {
    setStepIndex((i) => Math.max(0, i - 1));
  }

  // Decide card placement so it NEVER covers the highlighted element
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const targetInBottomHalf = rect ? rect.centerY > vh * 0.52 : false;

  const cardStyle = !rect
    ? { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' }
    : targetInBottomHalf
      ? { bottom: `${Math.max(20, vh - rect.top + 16)}px`, left: '50%', transform: 'translateX(-50%)' }
      : { top: `${Math.min(vh - 280, rect.top + rect.height + 16)}px`, left: '50%', transform: 'translateX(-50%)' };

  return (
    <div className="fixed inset-0 z-50">
      {/* Real dark backdrop without blurring the highlighted target */}
      {!rect && (
        <div className="absolute inset-0 bg-[#02060c]/78 transition-opacity duration-200" />
      )}

      {/* Glowing spotlight cutout around the active UI element */}
      {rect && (
        <div
          className="fixed rounded-2xl pointer-events-none transition-all duration-300 ease-out"
          style={{
            top: `${rect.top}px`,
            left: `${rect.left}px`,
            width: `${rect.width}px`,
            height: `${rect.height}px`,
            border: '2px solid rgba(0, 240, 255, 0.9)',
            boxShadow:
              '0 0 0 9999px rgba(2, 6, 12, 0.78), 0 0 24px rgba(0, 240, 255, 0.55), inset 0 0 12px rgba(0, 240, 255, 0.18)',
          }}
        />
      )}

      {/* Tooltip card positioned cleanly away from the spotlight */}
      <div
        className="fixed z-10 w-[calc(100%-2rem)] max-w-md transition-all duration-300 ease-out"
        style={cardStyle}
      >
        <div className="relative rounded-3xl border border-cyan-400/50 bg-[#0a121d] p-5 shadow-[0_24px_64px_-12px_rgba(0,0,0,0.92),0_0_32px_-10px_rgba(0,240,255,0.45)] space-y-4 overflow-hidden">
          <div className="scanline-overlay absolute inset-0 opacity-20" />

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

          <p className="relative text-xs text-slate-300 leading-relaxed">
            {current.description}
          </p>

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
      </div>
    </div>
  );
}

import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck, Sparkles, Lock } from 'lucide-react';
import Logo from './Logo.jsx';
import MobileNav from './MobileNav.jsx';
import ScannerView from './ScannerView.jsx';
import HistoryView from './HistoryView.jsx';
import OnboardingTour from './OnboardingTour.jsx';
import { demoStorage } from '../utils/demoStorage.js';

export default function OpenApp() {
  const [activeTab, setActiveTab] = useState('scanner');
  const [analyses, setAnalyses] = useState([]);
  const [loadingAnalyses, setLoadingAnalyses] = useState(false);
  const [showTour, setShowTour] = useState(false);

  const loadAnalyses = useCallback(async () => {
    setLoadingAnalyses(true);
    try {
      const res = await demoStorage.listAnalyses();
      setAnalyses(res.analyses || []);
    } finally {
      setLoadingAnalyses(false);
    }
  }, []);

  useEffect(() => {
    loadAnalyses();
  }, [loadAnalyses]);

  async function handleDeleteAnalysis(id) {
    await demoStorage.deleteAnalysis(id);
    setAnalyses((prev) => prev.filter((item) => item.id !== id));
  }

  function handleAnalysisSaved(created) {
    setAnalyses((prev) => [created, ...prev]);
  }

  const titles = {
    scanner: { title: 'Detector Vocal', sub: 'Versão completa · acesso livre' },
    history: { title: 'Histórico', sub: 'Salvo apenas nesta sessão' },
    profile: { title: 'Acesso Livre', sub: 'Todas as funções liberadas' },
  };

  return (
    <div className="min-h-dvh flex flex-col">
      {/* Native mobile sticky header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/75 bg-[#06090e]/88 backdrop-blur-xl safe-top">
        <div className="max-w-lg mx-auto px-4 pb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Logo size={38} showRing />
            <div className="min-w-0">
              <h1 className="font-display text-base font-bold text-white leading-tight truncate">
                {titles[activeTab].title}
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                {titles[activeTab].sub}
              </p>
            </div>
          </div>

          <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/12 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Livre
          </span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-4 pb-24">
        {activeTab === 'scanner' && (
          <ScannerView
            storageAdapter={demoStorage}
            onSaved={handleAnalysisSaved}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            items={analyses}
            loading={loadingAnalyses}
            onRefresh={loadAnalyses}
            onDelete={handleDeleteAnalysis}
          />
        )}

        {activeTab === 'profile' && (
          <div className="space-y-4 pb-6">
            <div className="panel-forensic rounded-3xl p-5 flex items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500/25 to-emerald-500/20 border border-emerald-400/35 text-emerald-200 font-display text-xl font-bold">
                V
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-base font-semibold text-white">
                  Modo Espelho Livre
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Acesso aberto sem login e sem banco de dados
                </p>
              </div>
            </div>

            <div className="panel-forensic rounded-3xl p-4 space-y-2.5 text-xs text-slate-300">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Todas as funções liberadas:
              </div>
              <p>• Gravação ao vivo e upload de áudio do WhatsApp</p>
              <p>• Filtro anti-ruído + IA neural Wav2Vec2 SER (7 emoções)</p>
              <p>• Descritores eGeMAPS (micro-tremor, jitter, shimmer, HNR)</p>
              <p>• Calibração de voz (5s), Sessão P&amp;R e ranking</p>
              <p>• Comparador de 2 áudios, player com picos e Card Stories</p>
            </div>

            <div className="panel-forensic rounded-3xl p-4 flex items-start gap-2.5 text-xs text-slate-300">
              <Lock className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
              <span>
                Os dados ficam salvos apenas na memória temporária desta aba (<strong>sessionStorage</strong>) e são apagados automaticamente ao fechá-la.
              </span>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab('scanner');
                setShowTour(true);
              }}
              className="w-full flex items-center justify-center gap-2 rounded-2xl border border-cyan-400/35 bg-gradient-to-r from-cyan-500/15 to-emerald-500/12 px-4 py-3.5 text-xs font-semibold text-cyan-200 active:scale-[0.98] transition"
            >
              <Sparkles className="h-4 w-4 text-cyan-300" />
              Ver Tutorial Interativo
            </button>
          </div>
        )}
      </main>

      <MobileNav
        activeTab={activeTab}
        onChange={setActiveTab}
        isAdmin={false}
      />

      {showTour && (
        <OnboardingTour
          isAdmin={false}
          onNavigateTab={setActiveTab}
          onFinish={() => {
            setShowTour(false);
            setActiveTab('scanner');
          }}
        />
      )}
    </div>
  );
}

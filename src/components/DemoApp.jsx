import React, { useCallback, useEffect, useState } from 'react';
import { Lock, ExternalLink, Sparkles, ShieldCheck } from 'lucide-react';
import Logo from './Logo.jsx';
import MobileNav from './MobileNav.jsx';
import ScannerView from './ScannerView.jsx';
import HistoryView from './HistoryView.jsx';
import { demoStorage } from '../utils/demoStorage.js';
import { buildTrackedCheckoutUrl } from '../utils/checkoutUrl.js';

export default function DemoApp() {
  const [activeTab, setActiveTab] = useState('scanner');
  const [analyses, setAnalyses] = useState([]);
  const [loadingAnalyses, setLoadingAnalyses] = useState(false);

  const checkoutUrl = buildTrackedCheckoutUrl();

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
    scanner: { title: 'Detector Vocal', sub: 'Versão de demonstração ao vivo' },
    history: { title: 'Histórico', sub: 'Salvo apenas nesta aba' },
    profile: { title: 'Desbloquear Acesso', sub: 'Assine para ver resultados reais' },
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

          <a
            href={checkoutUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 inline-flex items-center gap-1 rounded-full bg-gradient-to-r from-cyan-400 to-emerald-400 px-3 py-1 text-[10px] font-bold text-slate-950 active:scale-95 transition"
          >
            Assinar
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-4 pb-24">
        {activeTab === 'scanner' && (
          <ScannerView demoMode onSaved={handleAnalysisSaved} />
        )}

        {activeTab === 'history' && (
          <HistoryView
            demoMode
            items={analyses}
            loading={loadingAnalyses}
            onRefresh={loadAnalyses}
            onDelete={handleDeleteAnalysis}
          />
        )}

        {activeTab === 'profile' && (
          <div className="space-y-4 pb-6">
            <div className="panel-forensic rounded-3xl p-5 text-center space-y-3 border border-cyan-400/35">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-500/15 border border-cyan-400/35 text-cyan-300">
                <Lock className="h-7 w-7" />
              </div>
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  Você está no Modo Demonstração
                </h2>
                <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                  Suas análises desta aba ficam temporariamente em sessão e aparecem bloqueadas. Assine para desbloquear todos os resultados completos, histórico permanente e app instalável.
                </p>
              </div>
              <a
                href={checkoutUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-3.5 text-sm font-bold text-slate-950 shadow-[0_8px_24px_-6px_rgba(0,240,255,0.5)] active:scale-[0.98] transition"
              >
                <Sparkles className="h-4 w-4" />
                Assinar e Desbloquear Resultados
                <ExternalLink className="h-4 w-4" />
              </a>
            </div>

            <div className="panel-forensic rounded-3xl p-4 space-y-2 text-xs text-slate-300">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                O que você libera ao assinar:
              </div>
              <p>• Probabilidade completa de verdade e inconsistência</p>
              <p>• Estado emocional detalhado (7 emoções via Wav2Vec2 SER)</p>
              <p>• Mapa emocional por trecho e player com marcadores de pico</p>
              <p>• Calibração de voz, Sessão P&amp;R, Comparador e Card Stories</p>
              <p>• Histórico privado salvo na sua conta + app PWA no celular</p>
            </div>
          </div>
        )}
      </main>

      <MobileNav
        activeTab={activeTab}
        onChange={setActiveTab}
        isAdmin={false}
      />
    </div>
  );
}

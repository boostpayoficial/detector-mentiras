import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Shield } from 'lucide-react';
import { api } from './api.js';
import Logo from './components/Logo.jsx';
import LoginScreen from './components/LoginScreen.jsx';
import MobileNav from './components/MobileNav.jsx';
import ScannerView from './components/ScannerView.jsx';
import HistoryView from './components/HistoryView.jsx';
import ProfileView from './components/ProfileView.jsx';
import AdminView from './components/AdminView.jsx';
import InstallPwaBanner from './components/InstallPwaBanner.jsx';
import InstallGateScreen from './components/InstallGateScreen.jsx';
import NotificationBanner, { subscribeDeviceToPush } from './components/NotificationBanner.jsx';
import OnboardingTour from './components/OnboardingTour.jsx';

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState(null);
  const [activeTab, setActiveTab] = useState('scanner');
  const [analyses, setAnalyses] = useState([]);
  const [loadingAnalyses, setLoadingAnalyses] = useState(false);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installDismissed, setInstallDismissed] = useState(false);
  const [showNotifBanner, setShowNotifBanner] = useState(false);
  const [showTour, setShowTour] = useState(false);

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(display-mode: standalone)').matches ||
      window.navigator?.standalone === true);
  const isIos =
    typeof navigator !== 'undefined' &&
    /iPad|iPhone|iPod/.test(navigator.userAgent);
  const isAndroid =
    typeof navigator !== 'undefined' &&
    /Android/i.test(navigator.userAgent);
  const isMobile = isIos || isAndroid;

  // Capture PWA beforeinstallprompt for native install UX
  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const loadAnalyses = useCallback(async () => {
    setLoadingAnalyses(true);
    try {
      const res = await api.listAnalyses();
      setAnalyses(res.analyses || []);
    } catch (err) {
      if (err.status === 401 || err.status === 403) {
        setUser(null);
        setAnalyses([]);
      }
    } finally {
      setLoadingAnalyses(false);
    }
  }, []);

  // Verify existing HttpOnly cookie session on boot
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await api.me();
        if (active && res?.user) {
          setUser(res.user);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setAuthChecking(false);
      }
    })();
    return () => { active = false; };
  }, []);

  // Always fetch fresh isolated history whenever the authenticated user changes
  // and check Web Push notification prompt eligibility for non-lifetime subscribers
  useEffect(() => {
    if (user?.id) {
      loadAnalyses();

      // Show interactive tour automatically on first login of a new account
      if (!user.onboarding_completed) {
        setShowTour(true);
      }

      const eligibleForReminders = user.role !== 'admin' && user.plan_period !== 'lifetime';
      const supportsPush =
        typeof window !== 'undefined' &&
        'Notification' in window &&
        'serviceWorker' in navigator &&
        'PushManager' in window;

      if (eligibleForReminders && supportsPush) {
        if (Notification.permission === 'granted') {
          // Silently ensure this device subscription is registered for the current account
          subscribeDeviceToPush().catch(() => {});
          setShowNotifBanner(false);
        } else if (Notification.permission === 'default') {
          setShowNotifBanner(true);
        } else {
          setShowNotifBanner(false);
        }
      } else {
        setShowNotifBanner(false);
      }
    } else {
      setAnalyses([]);
      setShowNotifBanner(false);
    }
  }, [user?.id, user?.role, user?.plan_period, loadAnalyses]);

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    // Completely purge in-memory client state so next user never sees anything previous
    setUser(null);
    setAnalyses([]);
    setActiveTab('scanner');
    setInstallDismissed(false);
    setShowNotifBanner(false);
    setShowTour(false);
  }

  async function handleFinishTour() {
    setShowTour(false);
    setActiveTab('scanner');
    if (user && !user.onboarding_completed) {
      try {
        const res = await api.completeOnboarding();
        if (res?.user) setUser(res.user);
      } catch {
        // ignore network hiccup
      }
    }
  }

  async function handleInstallPwa() {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } finally {
      setInstallPrompt(null);
    }
  }

  async function handleDeleteAnalysis(id) {
    await api.deleteAnalysis(id);
    setAnalyses((prev) => prev.filter((item) => item.id !== id));
  }

  function handleAnalysisSaved(created) {
    setAnalyses((prev) => [created, ...prev]);
  }

  if (authChecking) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center gap-4 px-6">
        <Logo size={68} showRing />
        <div className="flex items-center gap-2 text-xs font-mono-tabular uppercase tracking-widest text-cyan-300/80">
          <Loader2 className="h-4 w-4 animate-spin" />
          Inicializando Unidade...
        </div>
      </div>
    );
  }

  if (!user) {
    // Mandatory PWA installation on BOTH iOS and Android before unlocking login
    if (isMobile && !isStandalone) {
      return (
        <InstallGateScreen
          installPrompt={installPrompt}
          isIos={isIos}
          onInstall={handleInstallPwa}
        />
      );
    }

    return (
      <LoginScreen
        onAuthenticated={(loggedUser) => {
          setAnalyses([]);
          setActiveTab('scanner');
          setUser(loggedUser);
        }}
      />
    );
  }

  const isAdmin = user.role === 'admin';
  const safeTab = activeTab === 'admin' && !isAdmin ? 'scanner' : activeTab;

  const titles = {
    scanner: { title: 'Detector Vocal', sub: 'Análise forense em tempo real' },
    history: { title: 'Histórico', sub: 'Registros isolados da sua conta' },
    admin: { title: 'Painel Admin', sub: 'Gestão de assinantes e webhooks' },
    profile: { title: 'Minha Conta', sub: 'Assinatura e segurança' },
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
                {titles[safeTab].title}
              </h1>
              <p className="text-[11px] text-slate-400 truncate">
                {titles[safeTab].sub}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdmin && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                <Shield className="h-3 w-3" />
                Admin
              </span>
            )}
            <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]" title="Online" />
          </div>
        </div>
      </header>

      {/* Main scrollable content */}
      <main className="flex-1 w-full max-w-lg mx-auto px-4 pt-4 pb-24">
        {!isStandalone && !installDismissed && (installPrompt || isIos) && (
          <InstallPwaBanner
            installPrompt={installPrompt}
            isIos={isIos}
            onInstall={handleInstallPwa}
            onDismiss={() => setInstallDismissed(true)}
          />
        )}

        {showNotifBanner && (
          <NotificationBanner
            onSubscribed={() => setShowNotifBanner(false)}
            onDismiss={() => setShowNotifBanner(false)}
          />
        )}

        {safeTab === 'scanner' && (
          <ScannerView onSaved={handleAnalysisSaved} />
        )}
        {safeTab === 'history' && (
          <HistoryView
            items={analyses}
            loading={loadingAnalyses}
            onRefresh={loadAnalyses}
            onDelete={handleDeleteAnalysis}
          />
        )}
        {safeTab === 'admin' && isAdmin && (
          <AdminView
            currentUserId={user.id}
            onStartTour={() => {
              setActiveTab('scanner');
              setShowTour(true);
            }}
          />
        )}
        {safeTab === 'profile' && (
          <ProfileView
            user={user}
            analysesCount={analyses.length}
            installPrompt={installPrompt}
            onInstallPwa={handleInstallPwa}
            onLogout={handleLogout}
          />
        )}
      </main>

      <MobileNav
        activeTab={safeTab}
        onChange={setActiveTab}
        isAdmin={isAdmin}
      />

      {showTour && (
        <OnboardingTour
          isAdmin={isAdmin}
          onNavigateTab={setActiveTab}
          onFinish={handleFinishTour}
        />
      )}
    </div>
  );
}

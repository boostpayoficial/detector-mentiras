import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowLeft,
  Lock,
  Mail,
  ShieldCheck,
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
  KeyRound,
  Fingerprint,
  ExternalLink,
} from 'lucide-react';
import Logo from './Logo.jsx';
import { api } from '../api.js';
import { buildTrackedCheckoutUrl } from '../utils/checkoutUrl.js';

export default function LoginScreen({ onAuthenticated }) {
  // 'email' | 'password' | 'set_password'
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [userName, setUserName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [isExpired, setIsExpired] = useState(false);

  async function handleCheckEmail(e) {
    e.preventDefault();
    setError('');
    setInfo('');
    setIsExpired(false);
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Digite um endereço de e-mail válido.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.checkEmail(trimmed);
      if (res.status === 'not_found') {
        setError(res.message || 'E-mail não encontrado. Acesso exclusivo para assinantes.');
        return;
      }
      if (res.status === 'inactive') {
        setIsExpired(true);
        setError(res.message || 'Sua assinatura está expirada ou inativa.');
        return;
      }

      setEmail(res.email || trimmed.toLowerCase());
      setUserName(res.name || '');

      if (res.status === 'needs_password') {
        setInfo(res.message || 'Primeiro acesso identificado! Defina sua senha abaixo.');
        setStep('set_password');
      } else {
        setStep('password');
      }
    } catch (err) {
      setError(err.message || 'Erro ao verificar e-mail.');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogin(e) {
    e.preventDefault();
    setError('');
    if (!password) {
      setError('Digite sua senha.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.login(email, password);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message || 'Senha incorreta.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSetPassword(e) {
    e.preventDefault();
    setError('');
    if (password.length < 6) {
      setError('A senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      setError('As senhas não coincidem. Digite exatamente igual nos dois campos.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.setPassword(email, password, confirmPassword);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err.message || 'Não foi possível definir sua senha.');
    } finally {
      setLoading(false);
    }
  }

  function goBackToEmail() {
    setStep('email');
    setPassword('');
    setConfirmPassword('');
    setError('');
    setInfo('');
  }

  return (
    <div className="min-h-dvh flex flex-col justify-between px-5 py-8 safe-top safe-bottom">
      {/* Top tactical status bar */}
      <div className="flex items-center justify-between text-[11px] font-mono-tabular uppercase tracking-widest text-slate-500 max-w-md w-full mx-auto">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_#10b981]" />
          Sistema Online
        </span>
        <span className="text-cyan-400/80">Acesso Restrito</span>
      </div>

      {/* Main auth card */}
      <div className="w-full max-w-md mx-auto my-auto py-6">
        <div className="flex flex-col items-center text-center mb-7">
          <Logo size={76} showRing className="mb-4" />
          <div className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/25 bg-cyan-500/10 px-3 py-1 text-[10px] font-mono-tabular uppercase tracking-[0.2em] text-cyan-300 mb-3">
            <Fingerprint className="h-3 w-3" />
            Unidade de Análise Vocal
          </div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-white">
            VoxTruth
          </h1>
          <p className="text-sm text-slate-400 mt-1 max-w-xs">
            Detector de mentira e estresse vocal em tempo real
          </p>
        </div>

        <div className="panel-forensic rounded-3xl p-6 relative overflow-hidden">
          <div className="scanline-overlay absolute inset-0 opacity-40" />

          {/* Step progress indicator */}
          <div className="relative flex items-center gap-2 mb-6">
            <div className={`h-1 flex-1 rounded-full transition-colors ${step === 'email' ? 'bg-cyan-400' : 'bg-emerald-400'}`} />
            <div className={`h-1 flex-1 rounded-full transition-colors ${step !== 'email' ? 'bg-cyan-400' : 'bg-slate-800'}`} />
          </div>

          {error && (
            <div className="relative mb-4 space-y-2.5">
              <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-200 leading-relaxed">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-400 mt-0.5" />
                <span>{error}</span>
              </div>
              {isExpired && (
                <a
                  href={buildTrackedCheckoutUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-400 to-emerald-400 px-4 py-3 text-xs font-bold text-slate-950 active:scale-[0.98] transition"
                >
                  Renovar Assinatura Agora
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>
          )}

          {info && (
            <div className="relative mb-4 flex items-start gap-2.5 rounded-2xl border border-cyan-500/30 bg-cyan-500/10 p-3.5 text-xs text-cyan-100 leading-relaxed">
              <KeyRound className="h-4 w-4 shrink-0 text-cyan-300 mt-0.5" />
              <span>{info}</span>
            </div>
          )}

          {/* STEP 1: EMAIL */}
          {step === 'email' && (
            <form onSubmit={handleCheckEmail} className="relative space-y-4">
              <div>
                <h2 className="font-display text-lg font-semibold text-white">
                  Identificação
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  Etapa 1 de 2 — Digite o e-mail da sua assinatura
                </p>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  E-mail
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoFocus
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seu@email.com"
                    className="w-full rounded-2xl border border-slate-700/70 bg-slate-950/70 pl-10 pr-4 py-3.5 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/20 transition"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_8px_24px_-6px_rgba(0,240,255,0.45)] active:scale-[0.98] transition disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Verificando...
                  </>
                ) : (
                  <>
                    Continuar
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </button>
            </form>
          )}

          {/* STEP 2A: PASSWORD LOGIN */}
          {step === 'password' && (
            <form onSubmit={handleLogin} className="relative space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    {userName ? `Olá, ${userName.split(' ')[0]}` : 'Digite sua senha'}
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5 truncate max-w-[230px]">
                    {email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={goBackToEmail}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700/70 bg-slate-900/70 px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white transition"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Trocar
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  Senha de acesso
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    autoComplete="current-password"
                    autoFocus
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-2xl border border-slate-700/70 bg-slate-950/70 pl-10 pr-11 py-3.5 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/20 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                    aria-label="Mostrar senha"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_8px_24px_-6px_rgba(0,240,255,0.45)] active:scale-[0.98] transition disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Entrando...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Entrar no Sistema
                  </>
                )}
              </button>
            </form>
          )}

          {/* STEP 2B: FIRST ACCESS — DEFINE PASSWORD WITH CONFIRMATION */}
          {step === 'set_password' && (
            <form onSubmit={handleSetPassword} className="relative space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">
                    Primeiro Acesso
                  </h2>
                  <p className="text-xs text-slate-400 mt-0.5 truncate max-w-[230px]">
                    {email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={goBackToEmail}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-700/70 bg-slate-900/70 px-2.5 py-1.5 text-[11px] text-slate-300 hover:text-white transition"
                >
                  <ArrowLeft className="h-3 w-3" />
                  Voltar
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  Criar nova senha
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    autoComplete="new-password"
                    autoFocus
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full rounded-2xl border border-slate-700/70 bg-slate-950/70 pl-10 pr-11 py-3.5 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/20 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                    aria-label="Mostrar senha"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-1.5">
                  Confirmar senha
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500" />
                  <input
                    type={showConfirm ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Repita a senha digitada"
                    className="w-full rounded-2xl border border-slate-700/70 bg-slate-950/70 pl-10 pr-11 py-3.5 text-sm text-white placeholder-slate-500 outline-none focus:border-cyan-400/70 focus:ring-2 focus:ring-cyan-400/20 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirm((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200"
                    aria-label="Mostrar confirmação"
                  >
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {confirmPassword && password !== confirmPassword && (
                  <p className="text-[11px] text-rose-400 mt-1.5">
                    As senhas ainda não coincidem.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-cyan-500 to-emerald-500 px-5 py-3.5 text-sm font-semibold text-slate-950 shadow-[0_8px_24px_-6px_rgba(0,240,255,0.45)] active:scale-[0.98] transition disabled:opacity-60"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="h-4 w-4" />
                    Salvar Senha e Entrar
                  </>
                )}
              </button>
            </form>
          )}
        </div>

        <p className="text-center text-[11px] text-slate-500 mt-5 leading-relaxed">
          Acesso exclusivo para assinantes ativos.<br />
          Sessão criptografada e dados 100% isolados por conta.
        </p>
      </div>

      <div className="text-center text-[10px] font-mono-tabular uppercase tracking-[0.18em] text-slate-600">
        VoxTruth Acoustic Forensics v1.0
      </div>
    </div>
  );
}

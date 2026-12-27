import React, { useState } from 'react';
import { Bell, X, Loader2, CheckCircle2 } from 'lucide-react';
import { api } from '../api.js';

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeDeviceToPush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    throw new Error('Notificações push não são suportadas neste navegador.');
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Permissão de notificações não concedida.');
  }

  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();

  if (!subscription) {
    const { publicKey } = await api.getVapidPublicKey();
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey),
    });
  }

  await api.subscribePush(subscription.toJSON());
  return subscription;
}

export default function NotificationBanner({ onSubscribed, onDismiss }) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function handleEnable() {
    setLoading(true);
    setError('');
    try {
      await subscribeDeviceToPush();
      setDone(true);
      setTimeout(() => {
        if (onSubscribed) onSubscribed();
      }, 1200);
    } catch (err) {
      setError(err?.message || 'Não foi possível ativar as notificações.');
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="mb-4 flex items-center gap-2.5 rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-3.5 py-3 text-xs font-semibold text-emerald-200">
        <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
        <span>Notificações ativadas! Enviaremos lembretes rápidos para você.</span>
      </div>
    );
  }

  return (
    <div className="mb-4 relative rounded-2xl border border-amber-400/35 bg-gradient-to-r from-amber-500/12 via-[#0d141f] to-cyan-500/10 p-3.5 overflow-hidden">
      <div className="relative flex items-center gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-300">
          <Bell className="h-5 w-5" />
        </div>

        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold text-white leading-tight">
            Ativar Notificações
          </p>
          <p className="text-[11px] text-slate-300 mt-0.5 leading-snug">
            Receba lembretes rápidos do VoxTruth para aproveitar sua assinatura.
          </p>
          {error && (
            <p className="text-[10px] text-rose-300 mt-1">{error}</p>
          )}
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={handleEnable}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-cyan-400 px-3 py-2 text-xs font-bold text-slate-950 active:scale-95 transition disabled:opacity-60"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Permitir'}
        </button>

        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 rounded-lg p-1 text-slate-400 hover:bg-slate-800/80 hover:text-white transition"
          aria-label="Fechar aviso de notificações"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

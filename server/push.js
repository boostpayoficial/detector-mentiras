import { createRequire } from 'node:module';
import { db } from './db.js';
import { isSubscriptionActive } from './subscription.js';

const require = createRequire(import.meta.url);
const webpush = require('web-push');

const SCHEDULE_SLOTS = [
  { hour: 10, key: '10' },
  { hour: 15, key: '15' },
  { hour: 20, key: '20' },
];

const REMINDER_MESSAGES = [
  {
    title: 'Recebeu algum áudio suspeito hoje?',
    body: 'Suba o áudio do WhatsApp no VoxTruth e analise o nível de tensão vocal em segundos.',
  },
  {
    title: 'Na dúvida se falou a verdade?',
    body: 'Grave a voz ou envie o áudio para checar micro-tremores, pausas e emoção com IA.',
  },
  {
    title: 'Hora do teste de voz! 🎙️',
    body: 'Seu detector vocal está pronto. Faça uma análise rápida direto no app.',
  },
  {
    title: 'Ficou desconfiado de alguma resposta?',
    body: 'Abra o VoxTruth e confira o mapa emocional trecho por trecho.',
  },
  {
    title: 'Lembrete VoxTruth',
    body: 'Você ainda tem acesso ativo! Aproveite para testar áudios novos e comparar resultados.',
  },
  {
    title: 'Análise vocal em 1 toque',
    body: 'Ouviu algo estranho no WhatsApp? Deixe a rede neural Wav2Vec2 analisar o tom emocional.',
  },
];

const WINBACK_MESSAGES = [
  {
    title: 'Sentimos sua falta no VoxTruth! 🎙️',
    body: 'Seu plano expirou. Volte a assinar e analise áudios do WhatsApp em segundos.',
  },
  {
    title: 'Ficou com dúvida em algum áudio hoje?',
    body: 'Reative sua assinatura no VoxTruth e libere a IA de detecção de tensão vocal novamente.',
  },
  {
    title: 'Seu detector vocal está te esperando',
    body: 'Renove seu acesso agora e volte a checar micro-tremores, pausas e emoção na voz.',
  },
  {
    title: 'Não fique na dúvida!',
    body: 'Seu acesso ao VoxTruth está pausado. Volte a assinar para continuar analisando áudios.',
  },
];

let vapidConfigured = false;
let cachedPublicKey = null;
let schedulerStarted = false;

function getSetting(key) {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setSetting(key, value) {
  db.prepare(`
    INSERT INTO app_settings (key, value, updated_at)
    VALUES (?, ?, datetime('now'))
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')
  `).run(key, value);
}

export function ensureVapidConfigured() {
  if (vapidConfigured && cachedPublicKey) return cachedPublicKey;

  let publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  let privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();

  if (!publicKey || !privateKey) {
    publicKey = getSetting('vapid_public_key') || '';
    privateKey = getSetting('vapid_private_key') || '';
  }

  if (!publicKey || !privateKey) {
    const generated = webpush.generateVAPIDKeys();
    publicKey = generated.publicKey;
    privateKey = generated.privateKey;
    setSetting('vapid_public_key', publicKey);
    setSetting('vapid_private_key', privateKey);
    console.log('[push] Chaves VAPID geradas e salvas no SQLite.');
  }

  const subject = process.env.VAPID_SUBJECT || `mailto:${process.env.ADMIN_EMAIL || 'contato@voxtruth.app'}`;
  webpush.setVapidDetails(subject, publicKey, privateKey);

  vapidConfigured = true;
  cachedPublicKey = publicKey;
  return publicKey;
}

export function getPublicVapidKey() {
  return ensureVapidConfigured();
}

function getLocalBrazilParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  });
  const parts = {};
  for (const p of formatter.formatToParts(date)) {
    parts[p.type] = p.value;
  }
  return {
    dateKey: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour === '24' ? '0' : parts.hour),
  };
}

function pickMessage(seed, isActive) {
  const list = isActive ? REMINDER_MESSAGES : WINBACK_MESSAGES;
  return list[Math.abs(seed) % list.length];
}

async function runPeriodicReminders() {
  try {
    ensureVapidConfigured();
    const { dateKey, hour } = getLocalBrazilParts();
    const activeSlot = SCHEDULE_SLOTS.find((s) => s.hour === hour);
    if (!activeSlot) return;

    const slotId = `${dateKey}:${activeSlot.key}`;

    // Target ALL non-lifetime, non-admin users indefinitely (active AND expired/canceled win-back!)
    const rows = db.prepare(`
      SELECT
        ps.id AS sub_id,
        ps.endpoint,
        ps.p256dh,
        ps.auth,
        u.id AS user_id,
        u.role,
        u.plan_period,
        u.subscription_status,
        u.expires_at
      FROM push_subscriptions ps
      JOIN users u ON u.id = ps.user_id
      WHERE u.role != 'admin'
        AND u.plan_period != 'lifetime'
        AND (ps.last_sent_slot IS NULL OR ps.last_sent_slot != ?)
    `).all(slotId);

    if (!rows.length) return;

    let sent = 0;
    for (const row of rows) {
      const active = isSubscriptionActive(row);
      const msg = pickMessage(row.user_id + hour + dateKey.charCodeAt(9), active);
      const payload = JSON.stringify({
        title: msg.title,
        body: msg.body,
        url: '/',
        tag: `voxtruth-reminder-${slotId}`,
      });

      try {
        await webpush.sendNotification(
          {
            endpoint: row.endpoint,
            keys: { p256dh: row.p256dh, auth: row.auth },
          },
          payload,
          { TTL: 3600 },
        );
        db.prepare(`
          UPDATE push_subscriptions
          SET last_sent_slot = ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(slotId, row.sub_id);
        sent++;
      } catch (err) {
        const status = err?.statusCode;
        // Automatically prune revoked/expired push endpoints
        if (status === 404 || status === 410) {
          db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(row.sub_id);
        } else {
          console.warn('[push] Falha ao enviar notificação:', status || err?.message);
        }
      }
    }

    if (sent > 0) {
      console.log(`[push] ${sent} notificação(ões) enviada(s) para o slot ${slotId} (America/Sao_Paulo).`);
    }
  } catch (err) {
    console.error('[push] Erro no agendador de notificações:', err?.message);
  }
}

export function startPushScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;
  ensureVapidConfigured();

  // Check every 10 minutes whether we entered a scheduled slot (10h, 15h, 20h BRT)
  setTimeout(runPeriodicReminders, 20_000);
  setInterval(runPeriodicReminders, 10 * 60 * 1000);
  console.log('[push] Agendador periódico ativo (10h, 15h e 20h BRT para assinantes não-vitalícios).');
}

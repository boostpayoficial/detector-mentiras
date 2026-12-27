import express from 'express';
import { db } from '../db.js';
import {
  cleanEmail,
  normalizePeriod,
  getPlanLabel,
  parseFlexibleDate,
  calculateExpirationIso,
} from '../subscription.js';
import { destroyAllUserSessions } from '../auth.js';

const router = express.Router();

const PAID_EVENTS = new Set([
  'order.paid',
  'order.approved',
  'payment.approved',
  'payment.paid',
  'subscription.active',
  'subscription.created',
  'subscription.renewed',
  'subscription.paid',
]);

const CANCEL_EVENTS = new Set([
  'order.refunded',
  'order.canceled',
  'order.cancelled',
  'order.chargeback',
  'subscription.canceled',
  'subscription.cancelled',
  'subscription.expired',
  'subscription.past_due',
]);

function logWebhook(meta, payload, processedOk = true, note = '') {
  try {
    db.prepare(`
      INSERT INTO webhook_logs (
        event, order_id, customer_email, status, period, amount,
        payload_json, processed_ok, note
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      meta.event || '',
      meta.orderId || '',
      meta.email || '',
      meta.status || '',
      meta.period || '',
      Number.isFinite(meta.amount) ? meta.amount : null,
      JSON.stringify(payload || {}).slice(0, 12000),
      processedOk ? 1 : 0,
      note,
    );
  } catch (err) {
    console.error('[webhook] Erro ao salvar log:', err.message);
  }
}

router.post('/checkout', (req, res) => {
  // Optional secret validation if WEBHOOK_SECRET is configured
  const expectedSecret = (process.env.WEBHOOK_SECRET || '').trim();
  if (expectedSecret) {
    const provided =
      req.headers['x-webhook-secret'] ||
      req.headers['x-api-key'] ||
      req.query.secret ||
      '';
    if (String(provided).trim() !== expectedSecret) {
      return res.status(401).json({ error: 'Webhook secret inválido.' });
    }
  }

  const payload = req.body;
  if (!payload || typeof payload !== 'object') {
    return res.status(400).json({ error: 'Payload JSON inválido.' });
  }

  const event = String(payload.event || '').trim().toLowerCase();
  const status = String(payload.status || '').trim().toLowerCase();
  const orderId = payload.id !== undefined ? String(payload.id) : String(payload.transaction_id || '');
  const amount = Number(payload.total_amount);

  const customer = payload.customer && typeof payload.customer === 'object' ? payload.customer : {};
  const email = cleanEmail(customer.email || payload.email || '');
  const name = String(customer.name || payload.name || '').trim().slice(0, 120);
  const phone = String(customer.phone || payload.phone || '').trim().slice(0, 40);
  const document = String(customer.document || '').trim().slice(0, 40);
  const externalId = String(customer.external_id || '').trim().slice(0, 80);

  const sub = payload.subscription && typeof payload.subscription === 'object' ? payload.subscription : null;

  // Determine subscription period: support trial_1d (is_trial: true), monthly, quarterly, annual;
  // if absent/empty, register as 'lifetime'
  const isTrialFlag = Boolean(sub?.is_trial || payload.is_trial);
  const rawPeriod = payload.subscription_period || sub?.period || (isTrialFlag ? 'trial_1d' : '');
  const planPeriod = normalizePeriod(rawPeriod);
  const planLabel = sub?.period_label ? String(sub.period_label).trim() : getPlanLabel(planPeriod);
  const durationDays = Number(sub?.duration_days || payload.duration_days || 0) || null;

  const productName = Array.isArray(payload.products) && payload.products[0]?.name
    ? String(payload.products[0].name).trim().slice(0, 80)
    : `Plano ${getPlanLabel(planPeriod)}`;

  const meta = { event, orderId, email, status, period: planPeriod, amount };

  if (!email || !email.includes('@')) {
    logWebhook(meta, payload, false, 'E-mail do cliente ausente ou inválido.');
    return res.status(400).json({ error: 'customer.email é obrigatório.' });
  }

  // Handle cancellation / refund / expiration events
  if (CANCEL_EVENTS.has(event) || ['refunded', 'canceled', 'cancelled', 'chargeback', 'expired'].includes(status)) {
    const existing = db.prepare('SELECT id, role FROM users WHERE email = ?').get(email);
    if (existing && existing.role !== 'admin') {
      const nextStatus = status === 'expired' || event === 'subscription.expired' ? 'expired' : 'canceled';
      db.prepare(`
        UPDATE users
        SET subscription_status = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(nextStatus, existing.id);
      destroyAllUserSessions(existing.id);
      logWebhook(meta, payload, true, `Assinatura atualizada para ${nextStatus}.`);
      return res.json({ ok: true, action: nextStatus, email });
    }
    logWebhook(meta, payload, true, 'Evento de cancelamento ignorado (usuário inexistente ou admin).');
    return res.json({ ok: true, action: 'ignored', email });
  }

  // Check if paid/active event
  const isPaid =
    PAID_EVENTS.has(event) ||
    status === 'paid' ||
    status === 'approved' ||
    sub?.status === 'active';

  if (!isPaid) {
    logWebhook(meta, payload, true, `Evento ignorado (status=${status || 'n/a'}).`);
    return res.json({ ok: true, action: 'ignored', email, event, status });
  }

  // Compute start and expiration date (1 day for trial_1d, same-day-of-month for monthly/quarterly/annual)
  const startRaw = sub?.current_period_start || payload.timestamp || payload.created_at || new Date().toISOString();
  const startIso = parseFlexibleDate(startRaw).toISOString();
  const expiresAt = planPeriod === 'lifetime' ? null : calculateExpirationIso(planPeriod, startIso, durationDays);

  const existing = db.prepare('SELECT * FROM users WHERE email = ?').get(email);

  if (!existing) {
    // New user arrives WITHOUT password -> first access prompts password setup with confirmation
    db.prepare(`
      INSERT INTO users (
        email, name, phone, document, external_id, password_hash, role,
        plan_period, plan_label, plan_name, subscription_status,
        current_period_start, expires_at, last_order_id
      ) VALUES (?, ?, ?, ?, ?, NULL, 'user', ?, ?, ?, 'active', ?, ?, ?)
    `).run(
      email,
      name,
      phone,
      document,
      externalId,
      planPeriod,
      planLabel,
      productName,
      startIso,
      expiresAt,
      orderId,
    );

    logWebhook(
      meta,
      payload,
      true,
      `Novo usuário criado (${planPeriod}${expiresAt ? `, vence em ${expiresAt.slice(0, 10)}` : ', vitalício'}).`,
    );

    return res.status(201).json({
      ok: true,
      action: 'created',
      email,
      plan_period: planPeriod,
      plan_label: planLabel,
      expires_at: expiresAt,
      needs_password_setup: true,
    });
  }

  // Existing user (e.g., renewal or upgrade): preserve existing password_hash & admin role!
  db.prepare(`
    UPDATE users
    SET name = COALESCE(NULLIF(?, ''), name),
        phone = COALESCE(NULLIF(?, ''), phone),
        document = COALESCE(NULLIF(?, ''), document),
        external_id = COALESCE(NULLIF(?, ''), external_id),
        plan_period = CASE WHEN role = 'admin' THEN 'lifetime' ELSE ? END,
        plan_label = CASE WHEN role = 'admin' THEN 'Vitalício' ELSE ? END,
        plan_name = ?,
        subscription_status = 'active',
        current_period_start = ?,
        expires_at = CASE WHEN role = 'admin' THEN NULL ELSE ? END,
        last_order_id = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    name,
    phone,
    document,
    externalId,
    planPeriod,
    planLabel,
    productName,
    startIso,
    expiresAt,
    orderId,
    existing.id,
  );

  logWebhook(
    meta,
    payload,
    true,
    `Assinatura atualizada/renovada (${planPeriod}${expiresAt ? `, vence em ${expiresAt.slice(0, 10)}` : ', vitalício'}).`,
  );

  return res.json({
    ok: true,
    action: 'updated',
    email,
    plan_period: existing.role === 'admin' ? 'lifetime' : planPeriod,
    plan_label: existing.role === 'admin' ? 'Vitalício' : planLabel,
    expires_at: existing.role === 'admin' ? null : expiresAt,
  });
});

export default router;

import express from 'express';
import { db, hashPassword, sanitizeUser } from '../db.js';
import { requireAdmin, destroyAllUserSessions } from '../auth.js';
import {
  cleanEmail,
  normalizePeriod,
  getPlanLabel,
  calculateExpirationIso,
} from '../subscription.js';

const router = express.Router();

router.use(requireAdmin);

router.get('/overview', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const totalUsers = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const activeUsers = db.prepare(`SELECT COUNT(*) AS c FROM users WHERE subscription_status = 'active'`).get().c;
  const pendingPassword = db.prepare(`SELECT COUNT(*) AS c FROM users WHERE password_hash IS NULL`).get().c;
  const totalAnalyses = db.prepare('SELECT COUNT(*) AS c FROM analyses').get().c;
  const totalWebhooks = db.prepare('SELECT COUNT(*) AS c FROM webhook_logs').get().c;

  const byPlan = db.prepare(`
    SELECT plan_period, COUNT(*) AS count
    FROM users
    GROUP BY plan_period
  `).all();

  return res.json({
    stats: {
      totalUsers,
      activeUsers,
      pendingPassword,
      totalAnalyses,
      totalWebhooks,
      byPlan,
    },
  });
});

router.get('/users', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const search = String(req.query.q || '').trim().toLowerCase();

  let rows;
  if (search) {
    const like = `%${search}%`;
    rows = db.prepare(`
      SELECT u.*,
        (SELECT COUNT(*) FROM analyses a WHERE a.user_id = u.id) AS analyses_count
      FROM users u
      WHERE lower(u.email) LIKE ? OR lower(u.name) LIKE ? OR lower(u.phone) LIKE ?
      ORDER BY u.role = 'admin' DESC, datetime(u.created_at) DESC
    `).all(like, like, like);
  } else {
    rows = db.prepare(`
      SELECT u.*,
        (SELECT COUNT(*) FROM analyses a WHERE a.user_id = u.id) AS analyses_count
      FROM users u
      ORDER BY u.role = 'admin' DESC, datetime(u.created_at) DESC
    `).all();
  }

  return res.json({
    users: rows.map((row) => ({
      ...sanitizeUser(row),
      analyses_count: row.analyses_count || 0,
    })),
  });
});

router.post('/users', (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'E-mail inválido.' });
  }

  const exists = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (exists) {
    return res.status(409).json({ error: 'Já existe um usuário com este e-mail.' });
  }

  const name = String(req.body?.name || '').trim().slice(0, 120);
  const phone = String(req.body?.phone || '').trim().slice(0, 40);
  const planPeriod = normalizePeriod(req.body?.plan_period);
  const planLabel = getPlanLabel(planPeriod);
  const planName = String(req.body?.plan_name || `Plano ${planLabel}`).trim().slice(0, 80);
  const status = ['active', 'expired', 'canceled'].includes(req.body?.subscription_status)
    ? req.body.subscription_status
    : 'active';
  const role = req.body?.role === 'admin' ? 'admin' : 'user';
  const nowIso = new Date().toISOString();

  let expiresAt = null;
  if (planPeriod !== 'lifetime') {
    if (req.body?.expires_at) {
      const parsed = new Date(req.body.expires_at);
      expiresAt = Number.isNaN(parsed.getTime())
        ? calculateExpirationIso(planPeriod, nowIso)
        : parsed.toISOString();
    } else {
      expiresAt = calculateExpirationIso(planPeriod, nowIso);
    }
  }

  const passwordHash = req.body?.password && String(req.body.password).length >= 6
    ? hashPassword(String(req.body.password))
    : null;

  const info = db.prepare(`
    INSERT INTO users (
      email, name, phone, role, plan_period, plan_label, plan_name,
      subscription_status, current_period_start, expires_at, password_hash
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    email,
    name,
    phone,
    role,
    planPeriod,
    planLabel,
    planName,
    status,
    nowIso,
    expiresAt,
    passwordHash,
  );

  const created = db.prepare(`
    SELECT u.*, 0 AS analyses_count FROM users u WHERE u.id = ?
  `).get(info.lastInsertRowid);

  return res.status(201).json({
    user: { ...sanitizeUser(created), analyses_count: 0 },
  });
});

router.patch('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }

  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Usuário não encontrado.' });
  }

  const nextEmail = req.body?.email !== undefined ? cleanEmail(req.body.email) : existing.email;
  if (!nextEmail || !nextEmail.includes('@')) {
    return res.status(400).json({ error: 'E-mail inválido.' });
  }
  if (nextEmail !== existing.email) {
    const dup = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(nextEmail, id);
    if (dup) {
      return res.status(409).json({ error: 'Este e-mail já está em uso por outra conta.' });
    }
  }

  const nextName = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 120) : existing.name;
  const nextPhone = req.body?.phone !== undefined ? String(req.body.phone).trim().slice(0, 40) : existing.phone;
  const nextRole = req.body?.role === 'admin' || req.body?.role === 'user' ? req.body.role : existing.role;
  const nextPeriod = req.body?.plan_period !== undefined
    ? normalizePeriod(req.body.plan_period)
    : existing.plan_period;
  const nextLabel = getPlanLabel(nextPeriod);
  const nextPlanName = req.body?.plan_name !== undefined
    ? String(req.body.plan_name).trim().slice(0, 80)
    : existing.plan_name;
  const nextStatus = ['active', 'expired', 'canceled'].includes(req.body?.subscription_status)
    ? req.body.subscription_status
    : existing.subscription_status;

  let nextExpiresAt = existing.expires_at;
  if (nextPeriod === 'lifetime') {
    nextExpiresAt = null;
  } else if (req.body?.expires_at === '' || req.body?.expires_at === null) {
    nextExpiresAt = calculateExpirationIso(nextPeriod, new Date().toISOString());
  } else if (req.body?.expires_at !== undefined) {
    const parsed = new Date(req.body.expires_at);
    if (!Number.isNaN(parsed.getTime())) {
      nextExpiresAt = parsed.toISOString();
    }
  } else if (nextPeriod !== existing.plan_period) {
    nextExpiresAt = calculateExpirationIso(nextPeriod, new Date().toISOString());
  }

  db.prepare(`
    UPDATE users
    SET email = ?,
        name = ?,
        phone = ?,
        role = ?,
        plan_period = ?,
        plan_label = ?,
        plan_name = ?,
        subscription_status = ?,
        expires_at = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    nextEmail,
    nextName,
    nextPhone,
    nextRole,
    nextPeriod,
    nextLabel,
    nextPlanName,
    nextStatus,
    nextExpiresAt,
    id,
  );

  // If account was deactivated or canceled, revoke active sessions immediately
  if (nextStatus !== 'active' && nextRole !== 'admin') {
    destroyAllUserSessions(id);
  }

  const updated = db.prepare(`
    SELECT u.*,
      (SELECT COUNT(*) FROM analyses a WHERE a.user_id = u.id) AS analyses_count
    FROM users u WHERE u.id = ?
  `).get(id);

  return res.json({
    user: { ...sanitizeUser(updated), analyses_count: updated.analyses_count || 0 },
  });
});

router.post('/users/:id/reset-password', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }
  const existing = db.prepare('SELECT id FROM users WHERE id = ?').get(id);
  if (!existing) {
    return res.status(404).json({ error: 'Usuário não encontrado.' });
  }
  db.prepare(`
    UPDATE users
    SET password_hash = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(id);
  destroyAllUserSessions(id);

  return res.json({ ok: true, message: 'Senha redefinida. No próximo login o usuário criará uma nova senha.' });
});

router.delete('/users/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }
  if (id === req.user.id) {
    return res.status(400).json({ error: 'Você não pode excluir sua própria conta de administrador.' });
  }
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Usuário não encontrado.' });
  }
  return res.json({ ok: true });
});

router.get('/webhooks', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const rows = db.prepare(`
    SELECT * FROM webhook_logs
    ORDER BY id DESC
    LIMIT 50
  `).all();
  return res.json({ logs: rows });
});

export default router;

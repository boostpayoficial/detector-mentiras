import express from 'express';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';
import { getPublicVapidKey } from '../push.js';

const router = express.Router();

router.use(requireAuth);

router.get('/vapid-public-key', (_req, res) => {
  res.json({ publicKey: getPublicVapidKey() });
});

router.get('/status', (req, res) => {
  const row = db.prepare(`
    SELECT COUNT(*) AS count FROM push_subscriptions WHERE user_id = ?
  `).get(req.user.id);
  res.json({
    subscribed: (row?.count || 0) > 0,
    eligible: req.user.role !== 'admin' && req.user.plan_period !== 'lifetime',
  });
});

router.post('/subscribe', (req, res) => {
  const sub = req.body?.subscription;
  const endpoint = String(sub?.endpoint || '').trim();
  const p256dh = String(sub?.keys?.p256dh || '').trim();
  const auth = String(sub?.keys?.auth || '').trim();

  if (!endpoint || !p256dh || !auth) {
    return res.status(400).json({ error: 'Inscrição de notificação inválida.' });
  }

  const userAgent = String(req.headers['user-agent'] || '').slice(0, 250);

  db.prepare(`
    INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET
      user_id = excluded.user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent,
      updated_at = datetime('now')
  `).run(req.user.id, endpoint, p256dh, auth, userAgent);

  return res.json({ ok: true });
});

router.delete('/subscribe', (req, res) => {
  const endpoint = String(req.body?.endpoint || '').trim();
  if (endpoint) {
    db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(endpoint, req.user.id);
  }
  return res.json({ ok: true });
});

export default router;

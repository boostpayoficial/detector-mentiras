import express from 'express';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';

const router = express.Router();

// Strictly isolated per authenticated user
router.use(requireAuth);

router.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const rows = db.prepare(`
    SELECT * FROM voice_baselines
    WHERE user_id = ?
    ORDER BY id DESC
    LIMIT 30
  `).all(req.user.id);
  res.json({ baselines: rows });
});

router.post('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const body = req.body || {};
  const label = String(body.label || '').trim().slice(0, 60);
  if (!label) {
    return res.status(400).json({ error: 'Informe um nome para a calibração (ex: João).' });
  }

  const info = db.prepare(`
    INSERT INTO voice_baselines (
      user_id, label, pitch_mean_hz, jitter_pct, shimmer_pct,
      hnr_db, micro_tremor, pause_ratio_pct, tension_score
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    label,
    Number(body.pitch_mean_hz) || 0,
    Number(body.jitter_pct) || 0,
    Number(body.shimmer_pct) || 0,
    Number(body.hnr_db) || 0,
    Number(body.micro_tremor) || 0,
    Number(body.pause_ratio_pct) || 0,
    Number(body.tension_score) || 0,
  );

  const created = db.prepare('SELECT * FROM voice_baselines WHERE id = ? AND user_id = ?').get(info.lastInsertRowid, req.user.id);
  res.status(201).json({ baseline: created });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }
  const info = db.prepare('DELETE FROM voice_baselines WHERE id = ? AND user_id = ?').run(id, req.user.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Calibração não encontrada.' });
  }
  res.json({ ok: true });
});

export default router;

import express from 'express';
import { db } from '../db.js';
import { requireAuth } from '../auth.js';

const router = express.Router();

// Strictly authenticated & isolated to req.user.id
router.use(requireAuth);

function formatAnalysisRow(row) {
  if (!row) return null;
  let metrics = {};
  let timeline = [];
  let insights = [];
  try { metrics = JSON.parse(row.metrics_json); } catch { /* noop */ }
  try { timeline = JSON.parse(row.timeline_json); } catch { /* noop */ }
  try { insights = JSON.parse(row.insights_json); } catch { /* noop */ }

  return {
    id: row.id,
    title: row.title,
    source_type: row.source_type,
    duration_sec: row.duration_sec,
    tension_score: row.tension_score,
    truth_probability: row.truth_probability,
    lie_probability: row.lie_probability,
    verdict: row.verdict,
    emotion: row.emotion,
    metrics,
    timeline,
    insights,
    created_at: row.created_at,
  };
}

router.get('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const rows = db.prepare(`
    SELECT * FROM analyses
    WHERE user_id = ?
    ORDER BY datetime(created_at) DESC, id DESC
    LIMIT 100
  `).all(req.user.id);

  return res.json({ analyses: rows.map(formatAnalysisRow) });
});

router.get('/:id', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }
  const row = db.prepare(`
    SELECT * FROM analyses
    WHERE id = ? AND user_id = ?
  `).get(id, req.user.id);

  if (!row) {
    return res.status(404).json({ error: 'Análise não encontrada.' });
  }
  return res.json({ analysis: formatAnalysisRow(row) });
});

router.post('/', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const body = req.body || {};

  const title = String(body.title || 'Gravação de Voz').trim().slice(0, 120) || 'Gravação de Voz';
  const sourceType = body.source_type === 'upload' ? 'upload' : 'microphone';
  const durationSec = Math.max(0, Math.min(3600, Number(body.duration_sec) || 0));
  const tensionScore = Math.max(0, Math.min(100, Math.round(Number(body.tension_score) || 0)));
  const truthProb = Math.max(0, Math.min(100, Math.round(Number(body.truth_probability) || 0)));
  const lieProb = Math.max(0, Math.min(100, Math.round(Number(body.lie_probability) || (100 - truthProb))));
  const verdict = String(body.verdict || 'INDÍCIO DE TENSÃO').slice(0, 80);
  const emotion = String(body.emotion || 'Neutro').slice(0, 60);

  const metricsJson = JSON.stringify(body.metrics && typeof body.metrics === 'object' ? body.metrics : {});
  const timelineJson = JSON.stringify(Array.isArray(body.timeline) ? body.timeline.slice(0, 120) : []);
  const insightsJson = JSON.stringify(Array.isArray(body.insights) ? body.insights.slice(0, 12) : []);

  const result = db.prepare(`
    INSERT INTO analyses (
      user_id, title, source_type, duration_sec, tension_score,
      truth_probability, lie_probability, verdict, emotion,
      metrics_json, timeline_json, insights_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    req.user.id,
    title,
    sourceType,
    durationSec,
    tensionScore,
    truthProb,
    lieProb,
    verdict,
    emotion,
    metricsJson,
    timelineJson,
    insightsJson,
  );

  const created = db.prepare('SELECT * FROM analyses WHERE id = ? AND user_id = ?').get(result.lastInsertRowid, req.user.id);
  return res.status(201).json({ analysis: formatAnalysisRow(created) });
});

router.delete('/:id', (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return res.status(400).json({ error: 'ID inválido.' });
  }
  const info = db.prepare('DELETE FROM analyses WHERE id = ? AND user_id = ?').run(id, req.user.id);
  if (info.changes === 0) {
    return res.status(404).json({ error: 'Análise não encontrada.' });
  }
  return res.json({ ok: true });
});

export default router;

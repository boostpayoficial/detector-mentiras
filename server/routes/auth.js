import express from 'express';
import { db, hashPassword, verifyPassword, sanitizeUser } from '../db.js';
import {
  createSession,
  destroySession,
  getAuthenticatedUser,
} from '../auth.js';
import { cleanEmail, isSubscriptionActive } from '../subscription.js';

const router = express.Router();

/**
 * Step 1 of two-step login: checks whether the email exists,
 * is active, and whether the user needs to create a password (first access).
 * No account registration is allowed here.
 */
router.post('/check-email', (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'Digite um e-mail válido.' });
  }

  const user = db.prepare('SELECT id, email, name, role, password_hash, subscription_status, plan_period, expires_at FROM users WHERE email = ?').get(email);

  if (!user) {
    return res.json({
      status: 'not_found',
      message: 'E-mail não encontrado. Este aplicativo é exclusivo para assinantes.',
    });
  }

  if (!isSubscriptionActive(user)) {
    return res.json({
      status: 'inactive',
      message: 'Sua assinatura está expirada ou inativa. Renove seu plano para acessar.',
    });
  }

  if (!user.password_hash) {
    return res.json({
      status: 'needs_password',
      email: user.email,
      name: user.name || '',
      message: 'Primeiro acesso identificado! Crie sua senha para continuar.',
    });
  }

  return res.json({
    status: 'ready',
    email: user.email,
    name: user.name || '',
  });
});

/**
 * Step 2A (first access): user registered via webhook without password
 * defines their password with confirmation.
 */
router.post('/set-password', (req, res) => {
  const email = cleanEmail(req.body?.email);
  const password = String(req.body?.password || '');
  const confirmPassword = String(req.body?.confirmPassword || '');

  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: 'E-mail inválido.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'A senha deve ter pelo menos 6 caracteres.' });
  }
  if (password !== confirmPassword) {
    return res.status(400).json({ error: 'As senhas não coincidem. Confira e tente novamente.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user) {
    return res.status(404).json({ error: 'Conta não encontrada.' });
  }
  if (!isSubscriptionActive(user)) {
    return res.status(403).json({ error: 'Sua assinatura está expirada ou inativa.' });
  }
  if (user.password_hash) {
    return res.status(409).json({
      error: 'Esta conta já possui uma senha cadastrada. Use a tela de login.',
    });
  }

  const pwHash = hashPassword(password);
  db.prepare(`
    UPDATE users
    SET password_hash = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(pwHash, user.id);

  // Clean any old sessions for safety and issue a brand new isolated session
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
  createSession(req, res, user.id);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  return res.json({ user: sanitizeUser(updated) });
});

/**
 * Step 2B (returning user): verifies email + password and issues an HttpOnly cookie session.
 */
router.post('/login', (req, res) => {
  const email = cleanEmail(req.body?.email);
  const password = String(req.body?.password || '');

  if (!email || !password) {
    return res.status(400).json({ error: 'Informe e-mail e senha.' });
  }

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !user.password_hash) {
    return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
  }

  if (!verifyPassword(password, user.password_hash)) {
    return res.status(401).json({ error: 'Senha incorreta. Tente novamente.' });
  }

  if (!isSubscriptionActive(user)) {
    return res.status(403).json({
      error: 'Sua assinatura expirou ou foi cancelada. Renove para continuar.',
      code: 'SUBSCRIPTION_INACTIVE',
    });
  }

  // Rotate any previous cookie session before issuing a fresh one
  destroySession(req, res);
  createSession(req, res, user.id);

  return res.json({ user: sanitizeUser(user) });
});

router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.setHeader('Cache-Control', 'no-store');
  return res.json({ ok: true });
});

router.get('/me', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }
  if (!isSubscriptionActive(user)) {
    destroySession(req, res);
    return res.status(403).json({
      error: 'Sua assinatura está expirada ou inativa.',
      code: 'SUBSCRIPTION_INACTIVE',
    });
  }
  return res.json({ user: sanitizeUser(user) });
});

router.post('/complete-onboarding', (req, res) => {
  res.setHeader('Cache-Control', 'no-store, private');
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Não autenticado.' });
  }
  db.prepare(`
    UPDATE users
    SET onboarding_completed = 1, updated_at = datetime('now')
    WHERE id = ?
  `).run(user.id);
  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
  return res.json({ user: sanitizeUser(updated) });
});

export default router;

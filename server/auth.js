import crypto from 'node:crypto';
import { db, sanitizeUser } from './db.js';
import { isSubscriptionActive } from './subscription.js';

export const SESSION_COOKIE_NAME = 'vld_session';
const SESSION_TTL_DAYS = 30;

function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function parseCookies(cookieHeader) {
  const result = {};
  if (!cookieHeader || typeof cookieHeader !== 'string') return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function shouldUseSecureCookie(req) {
  const envSetting = (process.env.COOKIE_SECURE || 'auto').toLowerCase();
  if (envSetting === 'true' || envSetting === '1') return true;
  if (envSetting === 'false' || envSetting === '0') return false;
  if (req.secure) return true;
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return false;
}

export function setSessionCookie(req, res, rawToken, maxAgeSeconds = SESSION_TTL_DAYS * 86400) {
  const secure = shouldUseSecureCookie(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(req, res) {
  const secure = shouldUseSecureCookie(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function createSession(req, res, userId) {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 86400 * 1000).toISOString();
  const userAgent = String(req.headers['user-agent'] || '').slice(0, 250);

  db.prepare(`
    INSERT INTO sessions (token_hash, user_id, user_agent, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(tokenHash, userId, userAgent, expiresAt);

  setSessionCookie(req, res, rawToken);
}

export function destroySession(req, res) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (rawToken) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
  }
  clearSessionCookie(req, res);
}

export function destroyAllUserSessions(userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

export function getAuthenticatedUser(req) {
  const cookies = parseCookies(req.headers.cookie);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  const tokenHash = hashToken(rawToken);
  const row = db.prepare(`
    SELECT u.*, s.expires_at AS session_expires_at
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash);

  if (!row) return null;

  const sessionExp = new Date(row.session_expires_at).getTime();
  if (Number.isNaN(sessionExp) || sessionExp <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return row;
}

export function requireAuth(req, res, next) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
  }
  if (!isSubscriptionActive(user)) {
    return res.status(403).json({
      error: 'Sua assinatura expirou ou está inativa. Renove para continuar usando o app.',
      code: 'SUBSCRIPTION_INACTIVE',
    });
  }
  req.user = user;
  req.userSafe = sanitizeUser(user);
  next();
}

export function requireAdmin(req, res, next) {
  const user = getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Autenticação necessária.' });
  }
  if (user.role !== 'admin') {
    return res.status(403).json({ error: 'Acesso restrito a administradores.' });
  }
  req.user = user;
  req.userSafe = sanitizeUser(user);
  next();
}

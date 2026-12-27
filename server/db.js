import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { cleanEmail } from './subscription.js';

const dbPath = process.env.DATABASE_PATH
  ? path.resolve(process.env.DATABASE_PATH)
  : path.resolve(process.cwd(), 'data', 'database.sqlite');

fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(String(password), salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      document TEXT NOT NULL DEFAULT '',
      external_id TEXT NOT NULL DEFAULT '',
      password_hash TEXT,
      role TEXT NOT NULL DEFAULT 'user',
      plan_period TEXT NOT NULL DEFAULT 'lifetime',
      plan_label TEXT NOT NULL DEFAULT 'Vitalício',
      plan_name TEXT NOT NULL DEFAULT '',
      subscription_status TEXT NOT NULL DEFAULT 'active',
      current_period_start TEXT,
      expires_at TEXT,
      last_order_id TEXT,
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

    CREATE TABLE IF NOT EXISTS analyses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'microphone',
      duration_sec REAL NOT NULL DEFAULT 0,
      tension_score INTEGER NOT NULL DEFAULT 0,
      truth_probability INTEGER NOT NULL DEFAULT 50,
      lie_probability INTEGER NOT NULL DEFAULT 50,
      verdict TEXT NOT NULL,
      emotion TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      timeline_json TEXT NOT NULL,
      insights_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_analyses_user_id ON analyses(user_id);
    CREATE INDEX IF NOT EXISTS idx_analyses_created_at ON analyses(created_at DESC);

    CREATE TABLE IF NOT EXISTS webhook_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event TEXT,
      order_id TEXT,
      customer_email TEXT,
      status TEXT,
      period TEXT,
      amount REAL,
      payload_json TEXT NOT NULL,
      processed_ok INTEGER NOT NULL DEFAULT 1,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_webhook_logs_created_at ON webhook_logs(created_at DESC);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      last_sent_slot TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_push_subs_user_id ON push_subscriptions(user_id);

    CREATE TABLE IF NOT EXISTS voice_baselines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      label TEXT NOT NULL,
      pitch_mean_hz REAL NOT NULL DEFAULT 0,
      jitter_pct REAL NOT NULL DEFAULT 0,
      shimmer_pct REAL NOT NULL DEFAULT 0,
      hnr_db REAL NOT NULL DEFAULT 0,
      micro_tremor REAL NOT NULL DEFAULT 0,
      pause_ratio_pct REAL NOT NULL DEFAULT 0,
      tension_score REAL NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_voice_baselines_user_id ON voice_baselines(user_id);
  `);

  // Safe migration for existing SQLite databases created before onboarding_completed existed
  const userCols = db.prepare(`PRAGMA table_info(users)`).all().map((c) => c.name);
  if (!userCols.includes('onboarding_completed')) {
    db.exec(`ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0`);
  }

  // Periodically prune expired sessions at startup
  db.prepare(`DELETE FROM sessions WHERE datetime(expires_at) <= datetime('now')`).run();

  seedAdminFromEnv();
}

function seedAdminFromEnv() {
  const adminEmail = cleanEmail(process.env.ADMIN_EMAIL || '');
  const adminPassword = process.env.ADMIN_PASSWORD || '';

  if (!adminEmail) {
    console.warn('[auth] ADMIN_EMAIL não definido. Configure ADMIN_EMAIL e ADMIN_PASSWORD no Easypanel.');
    return;
  }

  const existing = db.prepare('SELECT id, role, password_hash FROM users WHERE email = ?').get(adminEmail);

  if (!existing) {
    const pwHash = adminPassword ? hashPassword(adminPassword) : null;
    db.prepare(`
      INSERT INTO users (
        email, name, role, plan_period, plan_label, plan_name,
        subscription_status, password_hash, expires_at
      ) VALUES (?, ?, 'admin', 'lifetime', 'Vitalício', 'Administrador', 'active', ?, NULL)
    `).run(adminEmail, 'Administrador', pwHash);
    console.log(`[auth] Conta admin criada para ${adminEmail}`);
  } else {
    // Keep role as admin and sync password if ADMIN_PASSWORD is provided
    const pwHash = adminPassword ? hashPassword(adminPassword) : existing.password_hash;
    db.prepare(`
      UPDATE users
      SET role = 'admin',
          plan_period = 'lifetime',
          plan_label = 'Vitalício',
          subscription_status = 'active',
          expires_at = NULL,
          password_hash = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(pwHash, existing.id);
    console.log(`[auth] Conta admin sincronizada para ${adminEmail}`);
  }
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name || '',
    phone: row.phone || '',
    role: row.role,
    plan_period: row.plan_period,
    plan_label: row.plan_label,
    plan_name: row.plan_name || '',
    subscription_status: row.subscription_status,
    current_period_start: row.current_period_start,
    expires_at: row.expires_at,
    has_password: Boolean(row.password_hash),
    onboarding_completed: Boolean(row.onboarding_completed),
    last_order_id: row.last_order_id || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

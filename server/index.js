import path from 'node:path';
import fs from 'node:fs';
import express from 'express';
import { initDatabase } from './db.js';
import { startPushScheduler } from './push.js';
import authRoutes from './routes/auth.js';
import analysesRoutes from './routes/analyses.js';
import adminRoutes from './routes/admin.js';
import webhookRoutes from './routes/webhook.js';
import notificationsRoutes from './routes/notifications.js';
import baselinesRoutes from './routes/baselines.js';

initDatabase();
startPushScheduler();

const app = express();
const PORT = Number(process.env.PORT) || 80;

app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use(express.json({ limit: '2mb' }));

// Security headers for mobile PWA safety and zero cross-account caching
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  if (req.path.startsWith('/api/')) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'detector-mentiras', time: new Date().toISOString() });
});

// Fallback if Web Share Target POST hits the server before Service Worker activation
app.post('/share-target', (_req, res) => {
  res.redirect(303, '/');
});

app.use('/api/auth', authRoutes);
app.use('/api/analyses', analysesRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/baselines', baselinesRoutes);
// Support both singular and plural webhook paths
app.use('/api/webhook', webhookRoutes);
app.use('/api/webhooks', webhookRoutes);

// Serve root logo.webp directly as well
const rootLogoPath = path.resolve(process.cwd(), 'logo.webp');
app.get('/logo.webp', (req, res, next) => {
  const distLogo = path.resolve(process.cwd(), 'dist', 'logo.webp');
  if (fs.existsSync(distLogo)) return res.sendFile(distLogo);
  if (fs.existsSync(rootLogoPath)) return res.sendFile(rootLogoPath);
  next();
});

// Serve built Vite SPA
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(
    express.static(distDir, {
      index: false,
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('sw.js')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    }),
  );

  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      return res.status(404).json({ error: 'Rota não encontrada.' });
    }
    return res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('[server] Erro inesperado:', err);
  return res.status(500).json({ error: 'Erro interno no servidor.' });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`[server] Detector de Mentira pela Voz rodando na porta ${PORT}`);
});

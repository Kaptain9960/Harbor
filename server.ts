import http from 'http';
import path from 'path';
import dotenv from 'dotenv';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { createServer as createViteServer } from 'vite';
import { attachWebSocketServer } from './src/server/realtime.ts';
import { registerUploadRoutes } from './src/server/uploads.ts';
import { registerAuthRoutes } from './src/server/routes/auth.ts';
import { registerSocialRoutes } from './src/server/routes/social.ts';
import { registerMessagingRoutes } from './src/server/routes/messaging.ts';
import { registerEcosystemRoutes } from './src/server/routes/ecosystem.ts';
import { registerAdminRoutes } from './src/server/routes/admin.ts';

dotenv.config();

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true, limit: '4mb' }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again in a few minutes.' },
  });
  app.use('/api/auth/login', authLimiter);
  app.use('/api/auth/register', authLimiter);
  app.use('/api/auth/request-otp', authLimiter);

  const apiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api/', apiLimiter);

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'wechat' });
  });

  // Register REST & upload routes
  registerUploadRoutes(app);
  registerAuthRoutes(app);
  registerSocialRoutes(app);
  registerMessagingRoutes(app);
  registerEcosystemRoutes(app);
  registerAdminRoutes(app);

  // Handle multer/API errors cleanly
  app.use('/api', (err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('API error:', err);
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    res.status(400).json({ error: message });
  });

  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve('dist');
    app.use(express.static(distDir));
    app.use((_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  attachWebSocketServer(httpServer);

  const port = Number(process.env['PORT'] || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`WeChat server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start WeChat server:', err);
  process.exit(1);
});

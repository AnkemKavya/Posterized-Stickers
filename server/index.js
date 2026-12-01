import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { ENV, ROOT_DIR } from './config/env.js';
import { connectToDatabase } from './db/database.js';
import publicRoutes from './routes/publicRoutes.js';
import adminAuthRoutes from './routes/adminAuthRoutes.js';
import adminRoutes from './routes/adminRoutes.js';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  // Ensure MongoDB connection is ready for every API request (essential for Vercel serverless cold starts)
  app.use('/api', async (_req, _res, next) => {
    try {
      await connectToDatabase();
      next();
    } catch (err) {
      next(err);
    }
  });

  // API routes
  app.use('/api', publicRoutes);
  app.use('/api/admin/auth', adminAuthRoutes);
  app.use('/api/admin', adminRoutes);

  // Return 404 JSON for unknown /api/* paths
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Serve built frontend locally when running standalone Node server (Vercel serves dist/ directly via CDN)
  if (!ENV.IS_VERCEL) {
    const distDir = path.join(ROOT_DIR, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get(/^\/(?!api\/).*/, (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.use((err, _req, res, _next) => {
    console.error('[Server Error]', err);
    res.status(err.status || 500).json({
      error: err.message || 'Internal server error'
    });
  });

  return app;
}

const app = createApp();
export default app;

const isMainModule =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMainModule && !ENV.IS_VERCEL) {
  connectToDatabase()
    .then(() => {
      app.listen(ENV.PORT, () => {
        console.log(`[Posterized API] Server listening on http://localhost:${ENV.PORT}`);
      });
    })
    .catch((err) => {
      console.error('[Posterized API] Failed to connect to MongoDB:', err.message);
      process.exit(1);
    });
}

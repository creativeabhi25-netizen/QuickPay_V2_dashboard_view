import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApp } from './src/server/app.ts';
import { getDb } from './src/server/db/client.ts';
import { runMigrations } from './src/server/db/migrations.ts';
import { seedDatabase } from './src/server/db/seed.ts';
import { seedQuickPayV1 } from './src/server/db/seedV1.ts';

async function startServer() {
  const db = getDb();
  runMigrations(db);
  seedDatabase(db);
  seedQuickPayV1(db);

  const app = createApp();
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));

  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*all', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`QUICKPAY server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start QUICKPAY server:', err);
  process.exit(1);
});

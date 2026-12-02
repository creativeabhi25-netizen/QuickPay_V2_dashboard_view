import express, { type NextFunction, type Request, type Response } from 'express';
import { createRateLimiter } from './middleware/rateLimit.ts';
import { adminRouter } from './routes/adminRoutes.ts';
import { authRouter } from './routes/authRoutes.ts';
import { crmRouter } from './routes/crmRoutes.ts';
import { documentRouter } from './routes/documentRoutes.ts';
import { financeAdvancedRouter } from './routes/financeAdvancedRoutes.ts';
import { merchantRouter } from './routes/merchantRoutes.ts';
import { onboardingRouter } from './routes/onboardingRoutes.ts';
import { opsRouter } from './routes/opsRoutes.ts';
import { providerMgmtRouter } from './routes/providerMgmtRoutes.ts';
import { publicRouter } from './routes/publicRoutes.ts';
import { v1Router } from './routes/v1Routes.ts';

export function createApp() {
  const app = express();

  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '8mb' }));

  const globalApiLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 300,
    keyPrefix: 'global_api',
  });

  app.use('/api', globalApiLimiter);
  app.use('/api', v1Router);
  app.use('/api', publicRouter);
  app.use('/api', authRouter);
  app.use('/api', merchantRouter);
  app.use('/api', adminRouter);
  app.use('/api', crmRouter);
  app.use('/api', onboardingRouter);
  app.use('/api', documentRouter);
  app.use('/api', providerMgmtRouter);
  app.use('/api', financeAdvancedRouter);
  app.use('/api', opsRouter);

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[QUICKPAY API Error]', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected internal error occurred.' });
    }
  });

  return app;
}

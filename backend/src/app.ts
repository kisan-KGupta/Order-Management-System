import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { checkDatabaseHealth } from './config/database.js';
import { env } from './config/env.js';
import { authenticateSession } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAdminRouter } from './routes/adminUserRoutes.js';
import { createAuthRouter } from './routes/authRoutes.js';
import { createOrderRouter } from './routes/orderRoutes.js';
import { createProductRouter } from './routes/productRoutes.js';
import { createWholesalerRouter } from './routes/wholesalerRoutes.js';
import { NotFoundError } from './utils/errors.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'],
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(authenticateSession);

  app.get('/api/health', async (_req, res) => {
    const dbConnected = await checkDatabaseHealth();
    if (!dbConnected) {
      res.status(503).json({
        status: 'degraded',
        database: 'disconnected',
      });
      return;
    }

    res.status(200).json({
      status: 'ok',
      database: 'connected',
    });
  });

  app.use('/api/auth', createAuthRouter());
  app.use('/api/admin', createAdminRouter());
  app.use('/api/products', createProductRouter());
  app.use('/api/orders', createOrderRouter());
  app.use('/api/wholesaler', createWholesalerRouter());

  app.use((_req, _res, next) => {
    next(new NotFoundError('Endpoint not found'));
  });

  app.use(errorHandler);

  return app;
}

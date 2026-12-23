import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import http from 'http';
import path from 'path';
import { Server as SocketIOServer } from 'socket.io';
import { createServer as createViteServer } from 'vite';
import { env, validateStartupEnv } from './server/config/env.ts';
import { disconnectDatabase, store, verifyDatabaseConnection } from './server/database/index.ts';
import { requestLogger } from './server/middleware/logger.middleware.ts';
import { runReservationExpiryJob } from './server/modules/call/call.service.ts';
import { runOverdueFollowUpJob } from './server/modules/followup/followup.service.ts';
import { runDueRemindersJob } from './server/modules/reminder/reminder.service.ts';
import { createApiRouter } from './server/routes/index.ts';
import { getJwtSecret, verifyJwt } from './server/utils/crypto.ts';
import { attachSocketServer } from './server/utils/events.ts';
import { logger } from './server/utils/logger.ts';

async function startServer() {
  // 1. Validate required environment variables strictly before initializing anything.
  const startupEnv = validateStartupEnv();
  for (const warning of startupEnv.warnings) {
    logger.warn(warning);
  }

  // 2. Establish and verify live Neon PostgreSQL connection and schema migrations before accepting traffic.
 // 2. Verify Neon PostgreSQL connection before accepting traffic.
try {
  const dbCheck = await verifyDatabaseConnection();

  console.log('');
  console.log('==========================================');
  console.log('  DATABASE CONNECTION SUCCESSFUL');
  console.log('==========================================');
  console.log('  Database: PostgreSQL (Neon)');
  console.log('  Status:   CONNECTED');
  console.log(`  Latency:  ${dbCheck.latencyMs}ms`);
  console.log(`  Tables:   ${dbCheck.tableCount}`);
  console.log('==========================================');
  console.log('');

  logger.info('Verified Neon PostgreSQL connection', {
    latencyMs: dbCheck.latencyMs,
    tableCount: dbCheck.tableCount,
    nodeEnv: startupEnv.nodeEnv,
  });
} catch (error) {
  console.error('');
  console.error('==========================================');
  console.error('  DATABASE CONNECTION FAILED');
  console.error('==========================================');
  console.error(
    '  Error:',
    error instanceof Error ? error.message : String(error)
  );
  console.error('==========================================');
  console.error('');

  throw error;
}

  const app = express();
  const httpServer = http.createServer(app);

  // Reverse proxy trust for secure cookies and webhook URL reconstruction
  app.set('trust proxy', 1);

  // Security headers (relaxed CSP only in dev for Vite inline script compatibility)
  app.use(
    helmet({
      contentSecurityPolicy: startupEnv.isProduction
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "'unsafe-inline'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com'],
              connectSrc: ["'self'", 'ws:', 'wss:'],
              imgSrc: ["'self'", 'data:', 'blob:'],
              mediaSrc: ["'self'", 'blob:'],
              frameAncestors: ["'self'", 'https://aistudio.google.com', 'https://*.google.com'],
            },
          }
        : false,
      crossOriginEmbedderPolicy: false,
      frameguard: false,
    })
  );

  app.use(cookieParser());
  app.use(requestLogger);

  // Parse JSON everywhere EXCEPT raw webhook routes and raw audio segment uploads
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/webhooks/') || /\/api\/calls\/[^/]+\/recording\/segments/.test(req.path)) {
      return next();
    }
    return express.json({ limit: '2mb' })(req, res, next);
  });

  // Strict modular MVC API mounting
  app.use('/api', createApiRouter(store));

  // Authenticated Socket.IO with workspace & user room isolation
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    cors: { origin: false },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error('Authentication required'));
      const decoded = verifyJwt<{ sub: string; wid: string; role: string; sv: number }>(token, getJwtSecret());
      if (!decoded) return next(new Error('Invalid token'));
      const user = await store.findActiveUserById(decoded.sub, decoded.wid);
      if (!user || user.status !== 'ACTIVE' || user.sessionVersion !== decoded.sv) {
        return next(new Error('Session revoked'));
      }
      socket.data.userId = user.id;
      socket.data.workspaceId = user.workspaceId;
      socket.data.role = user.role;
      next();
    } catch (err) {
      logger.error('Socket.IO auth database lookup failed', {
        error: err instanceof Error ? err.message : String(err),
      });
      next(new Error('Authentication service unavailable'));
    }
  });

  io.on('connection', (socket) => {
    const { userId, workspaceId, role } = socket.data as { userId: string; workspaceId: string; role: string };
    socket.join(`workspace:${workspaceId}`);
    socket.join(`user:${userId}`);
    if (role === 'ADMIN') {
      socket.join(`workspace:${workspaceId}:admins`);
    }
    socket.emit('connected', { userId, workspaceId, role });
  });

  attachSocketServer(io);

  // Idempotent background jobs (expire ONLY `reserved` past TTL + overdue follow-up alerts + private reminder alerts)
  const jobTimer = setInterval(() => {
    void Promise.allSettled([
      runReservationExpiryJob(store),
      runOverdueFollowUpJob(store),
      runDueRemindersJob(store),
    ]).then((results) => {
      for (const r of results) {
        if (r.status === 'rejected') {
          logger.error('Background PostgreSQL job failed', {
            error: r.reason instanceof Error ? r.reason.message : String(r.reason),
          });
        }
      }
    });
  }, 15_000);
  jobTimer.unref();

  if (!startupEnv.isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api|\/socket\.io).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const shutdown = (signal: string) => {
    logger.info('Received shutdown signal, closing server and PostgreSQL pool', { signal });
    clearInterval(jobTimer);
    httpServer.close(async () => {
      await disconnectDatabase().catch((err) => {
        logger.error('Error disconnecting PostgreSQL pool', {
          error: err instanceof Error ? err.message : String(err),
        });
      });
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  // httpServer.listen(startupEnv.port, '0.0.0.0', () => {
  //   logger.info('Ringly server started', {
  //     port: startupEnv.port,
  //     mode: startupEnv.isProduction ? 'production' : 'development',
  //     database: 'postgres',
  //   });
  // });

const requestedPort = startupEnv.isProduction
  ? startupEnv.port
  : 0;

httpServer.listen(requestedPort, '0.0.0.0', () => {
  const address = httpServer.address();

  const actualPort =
    address && typeof address !== 'string'
      ? address.port
      : requestedPort;

  logger.info('Ringly server started', {
    port: actualPort,
    mode: startupEnv.isProduction ? 'production' : 'development',
    database: 'postgres',
  });
});


}

startServer().catch((err) => {
  logger.error('Fatal startup error', { error: err instanceof Error ? err.message : String(err) });
  process.exit(1);
});

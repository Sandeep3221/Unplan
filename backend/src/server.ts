import { createServer } from "node:http";
import { pino } from "pino";
import { createApp } from "./app.ts";
import { readEnv, readPushConfig, readRealtimeConfig, readStorageConfig } from "./config/env.ts";
import { createPrismaClient } from "./lib/prisma.ts";
import { createNeonRealtimeService } from "./lib/realtime.ts";
import { createNeonStorage } from "./lib/storage.ts";
import { createWebPushService } from "./modules/notifications/notifications.push.ts";
import { startNotificationWorker } from "./modules/notifications/notifications.worker.ts";

const env = readEnv();
const logger = pino({ level: env.LOG_LEVEL });
const prisma = env.DATABASE_URL ? createPrismaClient(env.DATABASE_URL) : undefined;
const storageConfig = readStorageConfig(env);
const storage = storageConfig ? createNeonStorage(storageConfig) : undefined;
const realtimeConfig = readRealtimeConfig(env);
const realtime = realtimeConfig ? createNeonRealtimeService(realtimeConfig) : undefined;
const pushConfig = readPushConfig(env);
const pushService = createWebPushService(pushConfig);

const app = createApp({
  db: prisma,
  authUrl: env.NEON_AUTH_BASE_URL,
  storage,
  realtime,
  pushService,
  corsOrigins: env.CORS_ORIGINS,
  trustLoopbackProxy: env.TRUST_LOOPBACK_PROXY,
  logger,
  checkDatabase: async () => {
    if (!prisma) return false;
    const [probe] = await prisma.$queryRaw<{ ready: boolean }[]>`
      SELECT to_regclass('"public"."AdminAuditLog"') IS NOT NULL AS ready
    `;
    return Boolean(probe?.ready);
  },
});

const workerEnabled =
  Boolean(prisma) &&
  (env.NOTIFICATION_WORKER_ENABLED ?? env.NODE_ENV !== "test");
const notificationWorker =
  workerEnabled && prisma
    ? startNotificationWorker({
        db: prisma,
        pushService,
        logger,
        outboxIntervalMs: env.NOTIFICATION_POLL_INTERVAL_MS,
        reminderIntervalMs: env.REMINDER_POLL_INTERVAL_MS,
        retentionDays: env.NOTIFICATION_RETENTION_DAYS,
      })
    : undefined;

const server = createServer({ requestTimeout: 30_000, headersTimeout: 10_000 }, app);
let shuttingDown = false;

function shutdown(signal: NodeJS.Signals) {
  if (shuttingDown) return;
  shuttingDown = true;

  logger.info({ signal }, "Shutting down");
  const deadline = setTimeout(() => {
    logger.error("Graceful shutdown timed out");
    server.closeAllConnections();
    process.exit(1);
  }, 10_000).unref();

  const workerStopped = notificationWorker?.stop();
  server.close(async (error) => {
    try {
      await workerStopped;
      await prisma?.$disconnect();
      if (error) {
        logger.error("HTTP server failed to close cleanly");
        process.exitCode = 1;
      }
    } catch {
      logger.error("Database client failed to disconnect cleanly");
      process.exitCode = 1;
    } finally {
      clearTimeout(deadline);
    }
  });
}

server.on("error", (error: NodeJS.ErrnoException) => {
  logger.error({ code: error.code }, "HTTP server error");
  process.exitCode = 1;
});

server.listen(env.PORT, env.HOST, () => {
  logger.info(
    {
      host: env.HOST,
      port: env.PORT,
      storageEnabled: Boolean(storage),
      realtimeEnabled: Boolean(realtime),
      pushEnabled: pushService.isConfigured,
      notificationWorkerEnabled: Boolean(notificationWorker),
    },
    "API listening"
  );
});

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

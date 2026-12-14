import { createServer } from "node:http";
import { pino } from "pino";
import { createApp } from "./app.ts";
import { readEnv, readStorageConfig } from "./config/env.ts";
import { createPrismaClient } from "./lib/prisma.ts";
import { createNeonStorage } from "./lib/storage.ts";

const env = readEnv();
const logger = pino({ level: env.LOG_LEVEL });
const prisma = env.DATABASE_URL ? createPrismaClient(env.DATABASE_URL) : undefined;
const storageConfig = readStorageConfig(env);
const storage = storageConfig ? createNeonStorage(storageConfig) : undefined;

const app = createApp({
  db: prisma,
  authUrl: env.NEON_AUTH_BASE_URL,
  storage,
  corsOrigins: env.CORS_ORIGINS,
  logger,
  checkDatabase: async () => {
    if (!prisma) return false;
    await prisma.$queryRaw`SELECT 1`;
    return true;
  },
});

const server = createServer(app);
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

  server.close(async (error) => {
    try {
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
  logger.info({ host: env.HOST, port: env.PORT, storageEnabled: Boolean(storage) }, "API listening");
});

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

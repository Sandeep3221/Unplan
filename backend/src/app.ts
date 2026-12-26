import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { handleError, notFound } from "./middleware/errors.ts";
import { createClientRateLimiter } from "./middleware/rate-limit.ts";
import { createHealthRouter } from "./modules/health/health.routes.ts";
import { communitiesRouter } from "./modules/communities/communities.routes.ts";
import { experiencesRouter } from "./modules/experiences/experiences.routes.ts";
import { messagingRouter } from "./modules/messaging/messaging.routes.ts";
import type { PushDeliveryService } from "./modules/notifications/notifications.push.ts";
import { notificationsRouter } from "./modules/notifications/notifications.routes.ts";
import { moderationRouter } from "./modules/moderation/moderation.routes.ts";
import { reportsRouter } from "./modules/reports/reports.routes.ts";
import { adminRouter } from "./modules/admin/admin.routes.ts";
import { participationRouter } from "./modules/participation/participation.routes.ts";
import { accountRouter, avatarsRouter, publicUsersRouter } from "./modules/users/users.routes.ts";
import type { RealtimeService } from "./lib/realtime.ts";
import type { ObjectStorage } from "./lib/storage.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";

interface AppOptions {
  db?: PrismaClient;
  authUrl?: string;
  storage?: ObjectStorage;
  realtime?: RealtimeService;
  pushService?: PushDeliveryService;
  corsOrigins: string[];
  trustLoopbackProxy?: boolean;
  logger: Logger;
  checkDatabase: () => Promise<boolean>;
}

export function createApp({
  corsOrigins,
  trustLoopbackProxy,
  logger,
  checkDatabase,
  db,
  authUrl,
  storage,
  realtime,
  pushService,
}: AppOptions) {
  const app = express();
  app.disable("x-powered-by");
  if (trustLoopbackProxy) app.set("trust proxy", "loopback");

  app.use(pinoHttp({
    logger,
    genReqId: (_req, res) => {
      const id = randomUUID();
      res.setHeader("X-Request-Id", id);
      return id;
    },
    quietReqLogger: true,
    wrapSerializers: false,
    serializers: {
      req: (req: IncomingMessage) => ({ method: req.method }),
      res: (res: ServerResponse) => ({ statusCode: res.statusCode }),
      err: () => ({ type: "RequestError" }),
    },
  }));
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  // Browsers send a preflight before each authorized call. Let them reuse the answer.
  app.use(cors({ origin: corsOrigins, maxAge: 7_200 }));
  app.use((_req, res, next) => {
    res.vary("Authorization");
    res.set("Cache-Control", "private, no-store");
    next();
  });
  app.get("/health", (_req, res) => {
    res.json({ success: true, status: "healthy" });
  });

  app.use("/api/v1", createClientRateLimiter());
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/v1", createHealthRouter(checkDatabase));
  app.use("/api/v1", notificationsRouter(db, authUrl, realtime, pushService));
  app.use("/api/v1", reportsRouter(db, authUrl));
  app.use("/api/v1", moderationRouter(db, authUrl));
  app.use("/api/v1", adminRouter(db, authUrl));
  app.use("/api/v1", messagingRouter(db, authUrl, storage, realtime));
  app.use("/api/v1", communitiesRouter(db, authUrl, storage));
  app.use("/api/v1", participationRouter(db, authUrl));
  app.use("/api/v1", experiencesRouter(db, authUrl, storage));
  app.use("/api/v1/users", publicUsersRouter(db, authUrl));
  app.use("/api/v1/avatars", avatarsRouter(db, storage));
  app.use("/api/v1/account", accountRouter(db, authUrl, storage));
  app.use(notFound);
  app.use(handleError);

  return app;
}

import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { handleError, notFound } from "./middleware/errors.ts";
import { createHealthRouter } from "./modules/health/health.routes.ts";
import { communitiesRouter } from "./modules/communities/communities.routes.ts";
import { experiencesRouter } from "./modules/experiences/experiences.routes.ts";
import { messagingRouter } from "./modules/messaging/messaging.routes.ts";
import type { PushDeliveryService } from "./modules/notifications/notifications.push.ts";
import { notificationsRouter } from "./modules/notifications/notifications.routes.ts";
import { participationRouter } from "./modules/participation/participation.routes.ts";
import { accountRouter, publicUsersRouter } from "./modules/users/users.routes.ts";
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
  logger: Logger;
  checkDatabase: () => Promise<boolean>;
}

export function createApp({
  corsOrigins,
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
  app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/v1", createHealthRouter(checkDatabase));
  app.use("/api/v1", notificationsRouter(db, authUrl, realtime, pushService));
  app.use("/api/v1", messagingRouter(db, authUrl, storage, realtime));
  app.use("/api/v1", communitiesRouter(db, authUrl, storage));
  app.use("/api/v1", participationRouter(db, authUrl));
  app.use("/api/v1", experiencesRouter(db, authUrl, storage));
  app.use("/api/v1/users", publicUsersRouter(db, authUrl));
  app.use("/api/v1/account", accountRouter(db, authUrl));
  app.use(notFound);
  app.use(handleError);

  return app;
}

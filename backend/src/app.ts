import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import type { Logger } from "pino";
import { pinoHttp } from "pino-http";
import { handleError, notFound } from "./middleware/errors.ts";
import { createHealthRouter } from "./modules/health/health.routes.ts";

import { accountRouter } from "./modules/users/users.routes.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";

interface AppOptions {
  db?: PrismaClient;
  authUrl?: string;
  corsOrigins: string[];
  logger: Logger;
  checkDatabase: () => Promise<boolean>;
}

export function createApp({ corsOrigins, logger, checkDatabase, db, authUrl }: AppOptions) {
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
  app.use(helmet());
  app.use(cors({ origin: corsOrigins }));
  app.use(express.json({ limit: "100kb" }));

  app.use("/api/v1", createHealthRouter(checkDatabase));
  app.use("/api/v1/account", accountRouter(db, authUrl));
  app.use(notFound);
  app.use(handleError);

  return app;
}

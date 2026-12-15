import "dotenv/config";
import { z } from "zod";

const origin = z.url({ protocol: /^https?$/, hostname: /.+/ }).pipe(
  z.string().refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  }, "Use an HTTP(S) origin without credentials, a path, or query parameters")
    .transform((value) => new URL(value).origin),
);

const optionalTrimmed = z.string().optional().transform((value) => value?.trim() || undefined);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  TRUST_LOOPBACK_PROXY: z.enum(["true", "false"]).default("false").transform((value) => value === "true"),
  HOST: z.string().trim().min(1).default("127.0.0.1"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z.string().default("http://localhost:3000")
    .transform((value) => value.split(",").map((item) => item.trim()).filter(Boolean))
    .pipe(z.array(origin)),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  NEON_AUTH_BASE_URL: z.preprocess(value => value || undefined, z.url({ protocol: /^https$/, hostname: /.+/ }).optional()),
  DATABASE_URL: optionalTrimmed
    .pipe(z.url({ protocol: /^postgres(?:ql)?$/, hostname: /.+/ }).optional()),
  AWS_ENDPOINT_URL_S3: optionalTrimmed
    .pipe(z.url({ protocol: /^https?$/, hostname: /.+/ }).optional()),
  AWS_ACCESS_KEY_ID: optionalTrimmed,
  AWS_SECRET_ACCESS_KEY: optionalTrimmed,
  AWS_REGION: optionalTrimmed,
  STORAGE_BUCKET: optionalTrimmed,
  NEON_REALTIME_URL: optionalTrimmed
    .pipe(z.url({ protocol: /^(?:wss?|https?)$/, hostname: /.+/ }).optional()),
  NEON_REALTIME_SECRET: optionalTrimmed,
  VAPID_PUBLIC_KEY: optionalTrimmed,
  VAPID_PRIVATE_KEY: optionalTrimmed,
  VAPID_SUBJECT: optionalTrimmed.refine(
    (value) => !value || /^(?:mailto:.+@.+|https:\/\/.+)$/i.test(value),
    "Use a mailto: or https:// VAPID subject"
  ),
  NOTIFICATION_WORKER_ENABLED: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === "true")),
  NOTIFICATION_POLL_INTERVAL_MS: z.coerce.number().int().min(1000).max(60_000).default(5000),
  REMINDER_POLL_INTERVAL_MS: z.coerce.number().int().min(5000).max(300_000).default(30_000),
  NOTIFICATION_RETENTION_DAYS: z.coerce.number().int().min(7).max(365).default(90),
});

export type Env = z.infer<typeof envSchema>;

export interface RealtimeConfig {
  url: string;
  secret: string;
  db: string;
}

export function readRealtimeConfig(env: Env): RealtimeConfig | undefined {
  if (!env.NEON_REALTIME_URL || !env.NEON_REALTIME_SECRET) {
    return undefined;
  }
  let dbName = "neondb";
  if (env.DATABASE_URL) {
    try {
      const parsed = new URL(env.DATABASE_URL);
      const pathDb = parsed.pathname.replace(/^\/+/, "");
      if (pathDb) dbName = pathDb;
    } catch {
      // Fallback to default database name
    }
  }
  return {
    url: env.NEON_REALTIME_URL,
    secret: env.NEON_REALTIME_SECRET,
    db: dbName,
  };
}

export interface PushConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export function readPushConfig(env: Env): PushConfig | undefined {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT) {
    return undefined;
  }
  return {
    publicKey: env.VAPID_PUBLIC_KEY,
    privateKey: env.VAPID_PRIVATE_KEY,
    subject: env.VAPID_SUBJECT,
  };
}

export interface StorageConfig {
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
  bucket: string;
}

export function readStorageConfig(env: Env): StorageConfig | undefined {
  if (
    !env.AWS_ENDPOINT_URL_S3 ||
    !env.AWS_ACCESS_KEY_ID ||
    !env.AWS_SECRET_ACCESS_KEY ||
    !env.AWS_REGION ||
    !env.STORAGE_BUCKET
  ) {
    return undefined;
  }
  return {
    endpoint: env.AWS_ENDPOINT_URL_S3,
    accessKeyId: env.AWS_ACCESS_KEY_ID,
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    region: env.AWS_REGION,
    bucket: env.STORAGE_BUCKET,
  };
}

export function readEnv(source: NodeJS.ProcessEnv = process.env) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path[0]))];
    throw new Error("Invalid server environment variables: " + fields.join(", "));
  }
  const env = result.data;
  if (env.NODE_ENV === "production") {
    const invalid: string[] = [];
    if (!env.DATABASE_URL) invalid.push("DATABASE_URL");
    if (!env.NEON_AUTH_BASE_URL) invalid.push("NEON_AUTH_BASE_URL");
    if (!source.CORS_ORIGINS || !env.CORS_ORIGINS.length || env.CORS_ORIGINS.some((url) => !url.startsWith("https://"))) {
      invalid.push("CORS_ORIGINS");
    }
    if (env.AWS_ENDPOINT_URL_S3 && !env.AWS_ENDPOINT_URL_S3.startsWith("https://")) invalid.push("AWS_ENDPOINT_URL_S3");
    if (env.NEON_REALTIME_URL && !/^(wss|https):\/\//.test(env.NEON_REALTIME_URL)) invalid.push("NEON_REALTIME_URL");
    if (invalid.length) throw Error("Invalid production server environment variables: " + invalid.join(", "));
  }
  return env;
}

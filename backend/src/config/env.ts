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
});

export type Env = z.infer<typeof envSchema>;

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
  return result.data;
}

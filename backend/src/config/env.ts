import "dotenv/config";
import { z } from "zod";

const origin = z.url({ protocol: /^https?$/, hostname: /.+/ }).pipe(
  z.string().refine((value) => {
    const url = new URL(value);
    return !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  }, "Use an HTTP(S) origin without credentials, a path, or query parameters")
    .transform((value) => new URL(value).origin),
);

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
  DATABASE_URL: z.string().optional()
    .transform((value) => value?.trim() || undefined)
    .pipe(z.url({ protocol: /^postgres(?:ql)?$/, hostname: /.+/ }).optional()),
});

export function readEnv(source: NodeJS.ProcessEnv = process.env) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map((issue) => issue.path[0]))];
    throw new Error("Invalid server environment variables: " + fields.join(", "));
  }
  return result.data;
}

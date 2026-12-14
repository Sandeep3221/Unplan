import { createNeonAuth } from "@neon/auth/next/server";

const baseUrl = process.env.NEON_AUTH_BASE_URL;
const secret = process.env.NEON_AUTH_COOKIE_SECRET;
export const auth = baseUrl && secret
  ? createNeonAuth({ baseUrl, cookies: { secret }, logLevel: "silent" })
  : null;

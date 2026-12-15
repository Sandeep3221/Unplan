import { PHASE_PRODUCTION_SERVER } from "next/constants.js";

function isHttpsUrl(value, path) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password &&
      !url.search && !url.hash && (path === undefined || url.pathname.replace(/\/$/, "") === path);
  } catch {
    return false;
  }
}

export default function config(phase) {
  if (phase === PHASE_PRODUCTION_SERVER) {
    const missing = [];
    if (!isHttpsUrl(process.env.NEXT_PUBLIC_SITE_URL, "")) missing.push("NEXT_PUBLIC_SITE_URL");
    if (!isHttpsUrl(process.env.NEXT_PUBLIC_API_URL, "/api/v1")) missing.push("NEXT_PUBLIC_API_URL");
    if (!isHttpsUrl(process.env.NEON_AUTH_BASE_URL)) missing.push("NEON_AUTH_BASE_URL");
    if ((process.env.NEON_AUTH_COOKIE_SECRET?.length ?? 0) < 32) missing.push("NEON_AUTH_COOKIE_SECRET");
    if (process.env.NEON_REALTIME_URL) {
      const url = process.env.NEON_REALTIME_URL.replace(/^wss:/, "https:");
      if (!isHttpsUrl(url)) missing.push("NEON_REALTIME_URL");
    }
    if (missing.length) throw Error("Invalid production frontend environment variables: " + missing.join(", "));
  }
  return {
    async headers() {
      return [{
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache" },
          { key: "Content-Security-Policy", value: "default-src 'self'; object-src 'none'" },
          { key: "X-Content-Type-Options", value: "nosniff" },
        ],
      }];
    },
  };
}

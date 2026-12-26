import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth/server";
import { apiBaseUrl } from "@/lib/api";

const guard = auth?.middleware({ loginUrl: "/auth/login" });
const memberPaths = /^\/(home|onboarding|messages|notifications|admin|safety|communities\/new)(?:\/|$)/;

export default async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const development = process.env.NODE_ENV === "development";
  const websocket = process.env.NEON_REALTIME_URL?.replace(/^http/, "ws");
  const connections = [apiBaseUrl, process.env.NEON_AUTH_BASE_URL, websocket]
    .filter((url): url is string => Boolean(url))
    .map((url) => new URL(url).origin);
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    // Local development serves API images over plain HTTP.
    `img-src 'self' https: blob: data:${development ? ` ${new URL(apiBaseUrl).origin}` : ""}`,
    "font-src 'self'",
    `connect-src 'self' ${connections.join(" ")}`,
    "frame-src 'none'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.delete("x-neon-auth-middleware");
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const protectedPage = memberPaths.test(request.nextUrl.pathname);
  const response = guard && protectedPage
    ? await guard(new NextRequest(request, { headers }))
    : NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set("X-Content-Type-Options", "nosniff");
  return response;
}

export const config = {
  matcher: ["/((?!api/|_next/|images/|icons/|sw\\.js|manifest\\.webmanifest|robots\\.txt|sitemap\\.xml).*)"],
};

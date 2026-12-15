export const apiBaseUrl =
  (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1").replace(/\/+$/, "");

export const apiRootUrl = apiBaseUrl.replace(/\/api\/v1\/?$/, "");

export function resolveApiMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return apiRootUrl + (path.startsWith("/") ? path : `/${path}`);
}

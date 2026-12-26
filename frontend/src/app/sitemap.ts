import type { MetadataRoute } from "next";
import { apiBaseUrl } from "@/lib/api";

export const dynamic = "force-dynamic";

async function publicPaths(path: "experiences" | "communities") {
  const query = new URLSearchParams({ limit: "24" });
  if (path === "communities") query.set("visibility", "PUBLIC");
  const paths: string[] = [];
  for (let page = 1; page <= 3; page++) {
    query.set("page", String(page));
    try {
      const response = await fetch(`${apiBaseUrl}/${path}?${query}`, { cache: "no-store", signal: AbortSignal.timeout(3_000) });
      if (!response.ok) break;
      const { data } = await response.json() as {
        data?: { items: { slug: string; visibility?: string; community?: { visibility: string } | null }[]; pagination: { hasMore: boolean } };
      };
      if (!data) break;
      for (const item of data.items) {
        if (item.visibility === "PRIVATE" || item.community?.visibility === "PRIVATE") continue;
        paths.push(`/${path}/${encodeURIComponent(item.slug)}`);
      }
      if (!data.pagination.hasMore) break;
    } catch {
      break;
    }
  }
  return paths;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  if (!site) return [];
  const [experiences, communities] = await Promise.all([publicPaths("experiences"), publicPaths("communities")]);
  return [...new Set(["/", "/explore", "/guidelines", ...experiences, ...communities])]
    .map((path) => ({ url: new URL(path, site).href }));
}

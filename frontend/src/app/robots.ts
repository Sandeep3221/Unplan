import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL;
  return {
    rules: [{
      userAgent: "*",
      disallow: ["/api/", "/auth/", "/home/", "/onboarding", "/messages", "/notifications", "/safety", "/admin", "/communities/new"],
    }],
    ...(site ? { sitemap: new URL("/sitemap.xml", site).href } : {}),
  };
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CommunityDetailClient } from "@/components/features/community-detail-client";
import { PublicNav } from "@/components/features/landing/public-nav";
import { Brand } from "@/components/layout/brand";
import { apiBaseUrl } from "@/lib/api";
import type { CommunityDetail } from "@/types/community";

function resolveMediaUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  const root = apiBaseUrl.replace(/\/api\/v1\/?$/, "");
  return root + (path.startsWith("/") ? path : `/${path}`);
}

async function fetchPublicCommunity(slug: string): Promise<CommunityDetail | null> {
  try {
    const response = await fetch(`${apiBaseUrl}/communities/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { success: boolean; data?: CommunityDetail };
    return json.success && json.data ? json.data : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const community = await fetchPublicCommunity(slug);
  if (!community) {
    return { title: "Community not found - Unplan" };
  }
  const coverUrl = resolveMediaUrl(community.coverUrl);
  const title = `${community.name} - Unplan`;
  const description =
    community.visibility === "PRIVATE"
      ? `${community.name} is a private club in ${community.location.name} on Unplan.`
      : community.description;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      ...(coverUrl ? { images: [{ url: coverUrl }] } : {}),
    },
  };
}

export default async function CommunityDetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const community = await fetchPublicCommunity(slug);
  if (!community) notFound();

  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]">
      <PublicNav />
      <CommunityDetailClient slug={slug} initialCommunity={community} />
      <footer className="border-t border-[var(--border)] bg-[var(--surface)] py-8">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Brand />
          <p className="text-xs text-[var(--ink-muted)]">Discover. Connect. Go.</p>
        </div>
      </footer>
    </div>
  );
}

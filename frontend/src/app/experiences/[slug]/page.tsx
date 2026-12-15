import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { ExperienceDetailContent } from "@/components/features/experience-detail-content";
import { PublicNav } from "@/components/features/landing/public-nav";
import { Brand } from "@/components/layout/brand";
import { apiBaseUrl, resolveApiMediaUrl } from "@/lib/api";
import type { PublicExperience } from "@/types/experience";

const fetchPublicExperience = cache(async (slug: string): Promise<PublicExperience | null> => {
  try {
    const response = await fetch(`${apiBaseUrl}/experiences/${encodeURIComponent(slug)}`, {
      cache: "no-store",
    });
    if (!response.ok) return null;
    const json = (await response.json()) as { success: boolean; data?: PublicExperience };
    return json.success && json.data ? json.data : null;
  } catch {
    return null;
  }
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const exp = await fetchPublicExperience(slug);
  if (!exp) {
    return {
      title: "Experience not found - Unplan", robots: { index: false },
    };
  }
  const coverUrl = resolveApiMediaUrl(exp.coverImage?.url);
  const title = `${exp.title || "Local experience"} - Unplan`;
  const description =
    exp.description?.slice(0, 155) ||
    `Join a local ${exp.category?.name ?? "activity"} in ${exp.location?.name ?? "North Bengal"} on Unplan.`;

  if (exp.status !== "PUBLISHED" || exp.community?.visibility === "PRIVATE") return { title, description, robots: { index: false } };
  return {
    title,
    description,
    alternates: { canonical: "/experiences/" + encodeURIComponent(exp.slug) },
    openGraph: {
      url: "/experiences/" + encodeURIComponent(exp.slug),
      title,
      description,
      ...(coverUrl ? { images: [{ url: coverUrl }] } : {}),
    },
  };
}

export default async function ExperienceDetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const experience = await fetchPublicExperience(slug);
  if (!experience) notFound();

  return (
    <div className="min-h-[100dvh] bg-[var(--canvas)] text-[var(--ink)]">
      <PublicNav />
      <ExperienceDetailContent experience={experience} />
      <footer className="hidden border-t border-[var(--border)] bg-[var(--surface)] lg:block">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-8 sm:px-6 lg:px-8">
          <Brand />
          <p className="text-xs text-[var(--ink-muted)]">Discover. Connect. Go.</p>
        </div>
      </footer>
    </div>
  );
}

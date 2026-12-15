"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Compass } from "@phosphor-icons/react";
import { ExperienceDetailContent } from "@/components/features/experience-detail-content";
import { buttonClasses } from "@/components/ui/button";
import { AUTH_SESSION_CHANGED } from "@/lib/auth/token";
import { getPublicExperienceBySlug } from "@/services/experiences";
import type { PublicExperience } from "@/types/experience";

export function PrivateExperienceFallback() {
  const params = useParams<{ slug?: string }>();
  const slug = typeof params?.slug === "string" ? params.slug : "";

  const [checking, setChecking] = useState(Boolean(slug));
  const [experience, setExperience] = useState<PublicExperience | null>(null);

  useEffect(() => {
    if (!slug) return;
    let pending: AbortController | undefined;
    const revalidate = () => {
      pending?.abort();
      pending = new AbortController();
      const { signal } = pending;
      void getPublicExperienceBySlug(slug, true, signal)
        .then((item) => { if (!signal.aborted) setExperience(item); })
        .catch(() => { if (!signal.aborted) setExperience(null); })
        .finally(() => { if (!signal.aborted) setChecking(false); });
    };
    const onVisibility = () => { if (document.visibilityState === "visible") revalidate(); };
    const onSession = () => { setExperience(null); revalidate(); };
    revalidate();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener(AUTH_SESSION_CHANGED, onSession);
    return () => {
      pending?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener(AUTH_SESSION_CHANGED, onSession);
    };
  }, [slug]);

  if (checking) {
    return (
      <main className="mx-auto max-w-5xl px-4 pb-20 pt-8 sm:px-6 lg:px-8">
        <div className="aspect-[16/9] animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
        <div className="mt-6 h-8 w-64 animate-pulse rounded-xl bg-[var(--surface-tint)]" />
      </main>
    );
  }

  if (experience) {
    return <ExperienceDetailContent experience={experience} />;
  }

  return (
    <main className="mx-auto flex max-w-lg flex-col items-center px-4 py-24 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
        <Compass className="h-7 w-7" weight="regular" aria-hidden="true" />
      </div>
      <h1 className="mt-5 text-3xl font-extrabold tracking-[-0.03em] text-[var(--ink)]">
        Experience not found
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)] sm:text-base">
        This experience may be an unpublished draft, part of a private community, or the link may
        be incorrect.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link
          href="/home/discover"
          className={buttonClasses({ variant: "primary", size: "md" })}
        >
          Open Discover
        </Link>
        <Link href="/" className={buttonClasses({ variant: "secondary", size: "md" })}>
          Back home
        </Link>
      </div>
    </main>
  );
}

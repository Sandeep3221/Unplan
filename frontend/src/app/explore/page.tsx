import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { LiveExperienceCard } from "@/components/features/experience-card";
import { PublicNav } from "@/components/features/landing/public-nav";
import { Brand } from "@/components/layout/brand";
import { buttonClasses } from "@/components/ui/button";
import { SlowLoadingNote } from "@/components/ui/slow-loading-note";
import { fetchPublicData } from "@/lib/public-api";
import type { CategoryOption, ExperienceListResponse, LocationOption } from "@/types/experience";

type Search = { town?: string | string[]; category?: string | string[]; page?: string | string[] };
type Filters = { town: string; category: string; page: number };

function single(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function readFilters(search: Search): Filters {
  const page = Number(single(search.page));
  return {
    town: single(search.town).toLowerCase(),
    category: single(search.category).toLowerCase(),
    page: Number.isInteger(page) && page > 1 && page <= 1000 ? page : 1,
  };
}

function townSlug(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}

function exploreHref({ town, category, page }: Partial<Filters>) {
  const query = new URLSearchParams();
  if (town) query.set("town", town);
  if (category) query.set("category", category);
  if (page && page > 1) query.set("page", String(page));
  return "/explore" + (query.size ? `?${query}` : "");
}

export async function generateMetadata({ searchParams }: { searchParams: Promise<Search> }): Promise<Metadata> {
  const { town, category, page } = readFilters(await searchParams);
  return {
    title: "Upcoming plans in North Bengal - Unplan",
    description: "Browse upcoming rides, treks, music sessions and meetups hosted by people in North Bengal.",
    alternates: { canonical: "/explore" },
    // Filtered lists repeat the same plans, so search engines only need the main page.
    ...(town || category || page > 1 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function PublicExplorePage({ searchParams }: { searchParams: Promise<Search> }) {
  const filters = readFilters(await searchParams);
  return (
    <div className="flex min-h-[100dvh] flex-col bg-[var(--canvas)] text-[var(--ink)]">
      <PublicNav />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pt-5 pb-16 sm:px-6 md:pt-8 lg:px-8">
        <h1 className="text-2xl leading-tight font-bold tracking-tight md:text-3xl">Upcoming plans</h1>
        <p className="mt-1.5 text-sm text-[var(--ink-secondary)] md:text-base">
          Hosted by people in North Bengal. Sign in when you find one to join.
        </p>
        <Suspense key={exploreHref(filters)} fallback={<PlansSkeleton />}>
          <PublicPlans {...filters} />
        </Suspense>
      </main>
      <footer className="border-t border-[var(--border)] bg-[var(--surface)] py-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          <Brand />
        </div>
      </footer>
    </div>
  );
}

async function PublicPlans({ town, category, page }: Filters) {
  const [towns, categories] = await Promise.all([
    fetchPublicData<LocationOption[]>("/locations"),
    fetchPublicData<CategoryOption[]>("/categories"),
  ]);
  const selectedTown = towns?.find((item) => townSlug(item.name) === town);
  const selectedCategory = categories?.find((item) => item.slug === category);

  const query = new URLSearchParams({ limit: "12", page: String(page) });
  if (selectedTown) query.set("locationId", selectedTown.id);
  if (selectedCategory) query.set("category", selectedCategory.slug);
  const plans = await fetchPublicData<ExperienceListResponse>(`/experiences?${query}`);

  const current = { town: selectedTown ? town : "", category: selectedCategory ? category : "" };
  const items = plans?.items ?? [];
  return (
    <>
      <FilterRow label="Towns" allLabel="All towns" active={current.town}
        options={(towns ?? []).map((item) => ({ value: townSlug(item.name), label: item.name }))}
        hrefFor={(value) => exploreHref({ ...current, town: value })} />
      <FilterRow label="Activity categories" allLabel="All activities" active={current.category}
        options={(categories ?? []).map((item) => ({ value: item.slug, label: item.name }))}
        hrefFor={(value) => exploreHref({ ...current, category: value })} />

      {items.length > 0 ? (
        <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((experience, index) => (
            <LiveExperienceCard key={experience.id} experience={experience} eager={index === 0} />
          ))}
        </div>
      ) : (
        <div className="grid justify-items-start gap-4 py-10">
          <div className="grid gap-1.5">
            <h2 className="text-lg font-bold sm:text-xl">
              {selectedCategory || selectedTown ? "No plans match yet" : "No upcoming plans yet"}
            </h2>
            <p className="max-w-md text-sm text-[var(--ink-secondary)]">
              {selectedCategory || selectedTown
                ? "Try another town or activity, or host the first one."
                : "Host the first one and neighbours can join."}
            </p>
          </div>
          <Link href="/home/host" className={buttonClasses({ variant: "primary" })}>Host an activity</Link>
        </div>
      )}

      {(page > 1 || plans?.pagination.hasMore) && (
        <nav aria-label="More plans" className="mt-8 flex justify-center gap-3">
          {page > 1 && (
            <Link href={exploreHref({ ...current, page: page - 1 })} className={buttonClasses({ variant: "secondary" })}>
              Previous
            </Link>
          )}
          {plans?.pagination.hasMore && (
            <Link href={exploreHref({ ...current, page: page + 1 })} className={buttonClasses({ variant: "secondary" })}>
              Next
            </Link>
          )}
        </nav>
      )}
    </>
  );
}

function FilterRow({ label, allLabel, active, options, hrefFor }: {
  label: string;
  allLabel: string;
  active: string;
  options: { value: string; label: string }[];
  hrefFor: (value: string) => string;
}) {
  return (
    <nav aria-label={label}
      className="no-scrollbar -mx-4 mt-3 flex gap-1 overflow-x-auto border-b border-[var(--border)] px-4 pb-1 sm:mx-0 sm:px-0 lg:flex-wrap">
      {[{ value: "", label: allLabel }, ...options].map((option) => (
        <Link key={option.value} href={hrefFor(option.value)} prefetch={false} scroll={false}
          aria-current={active === option.value ? "true" : undefined}
          className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-2.5 text-sm font-semibold focus-visible:outline-offset-[-2px] ${
            active === option.value
              ? "bg-[var(--accent-soft)] text-[var(--accent)]"
              : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
          }`}>
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

function PlansSkeleton() {
  return (
    <div role="status" aria-label="Loading plans" className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <div className="col-span-full empty:hidden"><SlowLoadingNote /></div>
      {[1, 2, 3].map((item) => (
        <div key={item} className="grid gap-3">
          <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
          <div className="h-3.5 w-32 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
          <div className="h-5 w-3/4 animate-pulse rounded-lg bg-[var(--surface-tint)]" />
        </div>
      ))}
    </div>
  );
}

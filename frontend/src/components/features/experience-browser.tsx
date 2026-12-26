"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type MouseEvent } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { categoriesQuery, discoveryFreshMs, hasPrivateDiscoveryData, locationsQuery, memberKey, updateDiscoveryBookmark, useMemberIdentity } from "@/hooks/member-queries";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowCounterClockwise,
  CaretDown,
  Compass,
  MagnifyingGlass,
  MapPin,
  SlidersHorizontal,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { Button, buttonClasses } from "@/components/ui/button";
import { LiveExperienceCard } from "@/components/features/experience-card";
import { InterestIcon } from "@/lib/interests";
import { Modal } from "@/components/ui/modal";
import { SlowLoadingNote } from "@/components/ui/slow-loading-note";
import { inputBaseClasses } from "@/components/ui/field";
import {
  listPublicExperiences,
  saveExperience,
  unsaveExperience,
} from "@/services/experiences";
import type {
  ExperienceType,
  PublicExperience,
} from "@/types/experience";
import type { Profile } from "@/types/profile";

type TimeframeValue = "upcoming" | "today" | "week" | "month";
type SortValue = "upcoming" | "newest";
type LoadState = "loading" | "error" | "success";

const timeframeOptions: { value: TimeframeValue; label: string }[] = [
  { value: "upcoming", label: "Upcoming" },
  { value: "today", label: "Today" },
  { value: "week", label: "Next 7 days" },
  { value: "month", label: "Next 30 days" },
];

const formatOptions: { value: ExperienceType | ""; label: string }[] = [
  { value: "", label: "All formats" },
  { value: "SPONTANEOUS", label: "Spontaneous" },
  { value: "PLANNED", label: "Planned" },
  { value: "ORGANIZED", label: "Organized" },
];

const sortOptions: { value: SortValue; label: string }[] = [
  { value: "upcoming", label: "Soonest first" },
  { value: "newest", label: "Newest" },
];

function readOption<T extends string>(options: { value: T; label: string }[], value: string | null, fallback: T): T {
  return options.find((option) => option.value === value)?.value ?? fallback;
}

export function ExperienceBrowser({
  mode,
  profile,
}: {
  mode: "discover" | "explore";
  profile: Profile;
}) {
  const reduce = useReducedMotion();
  const defaultTownId = mode === "discover" ? profile.location?.id ?? "" : "";

  const { data: categories = [] } = useQuery(categoriesQuery);
  const { data: locations = [] } = useQuery(locationsQuery);
  const queryClient = useQueryClient();
  const identity = useMemberIdentity();

  // Filters start from the URL so that Back, refresh and shared links keep them.
  const params = useSearchParams();
  const town = params.get("town");
  const [locationId, setLocationId] = useState(town === "all" ? "" : town ?? defaultTownId);
  const [categorySlug, setCategorySlug] = useState(params.get("category") ?? "");
  const [typeFilter, setTypeFilter] = useState(readOption(formatOptions, params.get("format"), ""));
  const [timeframe, setTimeframe] = useState(readOption(timeframeOptions, params.get("when"), "upcoming"));
  const [sort, setSort] = useState(readOption(sortOptions, params.get("sort"), "upcoming"));
  const [searchInput, setSearchInput] = useState((params.get("q") ?? "").slice(0, 80));
  const [searchQuery, setSearchQuery] = useState(searchInput);

  // Mobile filter sheet staged state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draftLocationId, setDraftLocationId] = useState(defaultTownId);
  const [draftType, setDraftType] = useState<ExperienceType | "">("");
  const [draftTimeframe, setDraftTimeframe] = useState<TimeframeValue>("upcoming");
  const [draftSort, setDraftSort] = useState<SortValue>("upcoming");

  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const timer = setTimeout(() => setSearchQuery(searchInput.trim()), 260);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (locationId !== defaultTownId) next.set("town", locationId || "all");
    if (categorySlug) next.set("category", categorySlug);
    if (typeFilter) next.set("format", typeFilter);
    if (timeframe !== "upcoming") next.set("when", timeframe);
    if (sort !== "upcoming") next.set("sort", sort);
    if (searchQuery) next.set("q", searchQuery);
    const query = next.toString();
    if (query !== window.location.search.slice(1)) {
      // Keeping the router's own state updates only the address. A new state would make
      // Next.js handle this as a navigation and cancel a tab change already in progress.
      window.history.replaceState(window.history.state, "", `/home/${mode}${query ? `?${query}` : ""}`);
    }
  }, [categorySlug, defaultTownId, locationId, mode, searchQuery, sort, timeframe, typeFilter]);

  const filters = { locationId, category: categorySlug, type: typeFilter, q: searchQuery, timeframe, sort };
  const feed = useInfiniteQuery({
    queryKey: memberKey(identity, "discover", filters),
    queryFn: ({ pageParam, signal }) => listPublicExperiences({ ...filters, page: pageParam, limit: 12 }, true, signal),
    initialPageParam: 1,
    getNextPageParam: (last) => last.pagination.hasMore ? last.pagination.page + 1 : undefined,
    staleTime: discoveryFreshMs,
    placeholderData: keepPreviousData,
    meta: { mixedAccess: true },
    refetchOnWindowFocus: (query) => hasPrivateDiscoveryData(query) ? "always" : true,
    refetchInterval: (query) => hasPrivateDiscoveryData(query) ? 30_000 : false,
  });
  const items = feed.data?.pages.flatMap((page) => page.items) ?? [];
  const total = feed.data?.pages[0]?.pagination.total ?? 0;
  const loadState: LoadState = feed.isPending || (feed.isError && feed.isFetching && !feed.data) ? "loading" :
    feed.isError && (!feed.data || (feed.isRefetchError && items.some((item) => item.community?.visibility === "PRIVATE"))) ? "error" : "success";
  const error = feed.error?.message ?? "";
  const moreError = feed.isFetchNextPageError ? error : "";
  const loadingMore = feed.isFetchingNextPage;
  const hasMore = feed.hasNextPage;

  function loadMore() {
    if (!feed.isFetching) void feed.fetchNextPage({ cancelRefetch: false });
  }

  async function handleToggleSave(experience: PublicExperience) {
    if (savingIds[experience.id]) return;
    const nextSaved = !experience.isSaved;
    setSavingIds((prev) => ({ ...prev, [experience.id]: true }));
    await queryClient.cancelQueries({ queryKey: memberKey(identity, "discover"), predicate: (query) => Boolean(query.state.data) });
    updateDiscoveryBookmark(queryClient, identity, experience.id, nextSaved);
    try {
      if (nextSaved) {
        await saveExperience(experience.id);
      } else {
        await unsaveExperience(experience.id);
      }
    } catch {
      updateDiscoveryBookmark(queryClient, identity, experience.id, !nextSaved);
    } finally {
      setSavingIds((prev) => {
        const next = { ...prev };
        delete next[experience.id];
        return next;
      });
    }
  }

  function openFilterSheet(event: MouseEvent<HTMLButtonElement>) {
    event.currentTarget.focus({ preventScroll: true });
    setDraftLocationId(locationId);
    setDraftType(typeFilter);
    setDraftTimeframe(timeframe);
    setDraftSort(sort);
    setSheetOpen(true);
  }

  function applyFilterSheet() {
    if (locationId === draftLocationId && typeFilter === draftType && timeframe === draftTimeframe && sort === draftSort) {
      setSheetOpen(false);
      return;
    }
    setLocationId(draftLocationId);
    setTypeFilter(draftType);
    setTimeframe(draftTimeframe);
    setSort(draftSort);
    setSheetOpen(false);
  }

  function resetAllFilters() {
    setLocationId(defaultTownId);
    setCategorySlug("");
    setTypeFilter("");
    setTimeframe("upcoming");
    setSort("upcoming");
    setSearchInput("");
    setSearchQuery("");
    setDraftLocationId(defaultTownId);
    setDraftType("");
    setDraftTimeframe("upcoming");
    setDraftSort("upcoming");
  }

  const activeTownName =
    locations.find((loc) => loc.id === locationId)?.name ??
    (mode === "discover" && locationId === profile.location?.id
      ? profile.location?.name
      : undefined);

  const activeFilterCount =
    (typeFilter ? 1 : 0) +
    (timeframe !== "upcoming" ? 1 : 0) +
    (sort !== "upcoming" ? 1 : 0) +
    (locationId !== defaultTownId ? 1 : 0);

  const hasAnyCustomFilter = activeFilterCount > 0 || Boolean(categorySlug) || Boolean(searchQuery);

  const townOptions = [
    { value: "", label: "All towns" },
    ...locations.map((location) => ({ value: location.id, label: location.name })),
  ];
  if (defaultTownId && !townOptions.some((town) => town.value === defaultTownId)) {
    townOptions.push({ value: defaultTownId, label: profile.location?.name ?? "Home town" });
  }
  const filterFields = [
    { label: "Town", options: townOptions, value: locationId, draft: draftLocationId, set: setLocationId, stage: setDraftLocationId },
    { label: "Format", options: formatOptions, value: typeFilter, draft: draftType, set: (value: string) => setTypeFilter(value as ExperienceType | ""), stage: (value: string) => setDraftType(value as ExperienceType | "") },
    { label: "When", options: timeframeOptions, value: timeframe, draft: draftTimeframe, set: (value: string) => setTimeframe(value as TimeframeValue), stage: (value: string) => setDraftTimeframe(value as TimeframeValue) },
    { label: "Sort by", options: sortOptions, value: sort, draft: draftSort, set: (value: string) => setSort(value as SortValue), stage: (value: string) => setDraftSort(value as SortValue) },
  ];
  const categoryOptions = [{ id: "all", slug: "", name: "All" }, ...categories];

  return (
    <div className="grid min-w-0 gap-3 md:gap-5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
        <h1 className="min-w-0 text-xl leading-tight font-bold tracking-tight md:text-3xl">
          <button type="button" onClick={openFilterSheet} aria-haspopup="dialog"
            aria-label={`Change town, ${activeTownName ?? "all towns"}`}
            className="flex min-h-11 min-w-0 items-center gap-1.5 rounded-lg text-left md:hidden">
            <MapPin className="size-[18px] shrink-0 text-[var(--accent)]" weight="fill" aria-hidden="true" />
            <span className="min-w-0 [overflow-wrap:anywhere]">{activeTownName ?? "All towns"}</span>
            <CaretDown className="size-3 shrink-0 text-[var(--ink-muted)]" weight="bold" aria-hidden="true" />
          </button>
          <span className="hidden [overflow-wrap:anywhere] md:inline">
            {mode === "explore" ? "Explore" : activeTownName ? `In ${activeTownName}` : "Discover"}
          </span>
        </h1>
        <nav aria-label="Discovery area" className="flex shrink-0 items-center gap-2">
          {([{ path: "discover", label: "Nearby" }, { path: "explore", label: "Explore" }] as const).map(({ path, label }) => (
            <Link key={path} href={`/home/${path}`} aria-current={mode === path ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-lg px-2 text-sm font-semibold transition-colors active:bg-[var(--surface-tint)] ${
                mode === path ? "text-[var(--accent)] underline decoration-2 underline-offset-4" : "text-[var(--ink-secondary)]"
              }`}>
              {label}
            </Link>
          ))}
        </nav>
      </div>

      <div className="flex min-w-0 flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2 md:min-w-40">
          <div className="relative min-w-0 flex-1">
            <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 size-[18px] -translate-y-1/2 text-[var(--ink-secondary)]" aria-hidden="true" />
            <input type="search" aria-label="Search experiences" placeholder="Find a plan" value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              className="h-11 w-full min-w-0 rounded-xl border border-[var(--border-control)] bg-[var(--surface)] pl-10 pr-2 text-base text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-offset-0 md:text-sm" />
          </div>
          <button type="button" onClick={openFilterSheet} aria-haspopup="dialog"
            aria-label={activeFilterCount ? `Open filters, ${activeFilterCount} active` : "Open filters"}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-semibold transition-colors active:bg-[var(--surface-tint)] md:hidden ${
              activeFilterCount ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]" : "border-[var(--border-strong)] bg-[var(--surface)]"
            }`}>
            <SlidersHorizontal className="size-[18px] shrink-0" aria-hidden="true" />
            Filters
            {activeFilterCount > 0 && <span className="tabular-nums" aria-hidden="true">{activeFilterCount}</span>}
          </button>
        </div>
        <div className="hidden min-w-0 max-w-full flex-wrap items-center gap-2 md:flex">
          {filterFields.map((field) => (
            <select key={field.label} aria-label={field.label} value={field.value}
              onChange={(event) => {
                field.set(event.target.value);
              }}
              className="h-10 min-w-0 max-w-32 rounded-xl border border-[var(--border-control)] bg-[var(--surface)] px-2.5 text-sm font-medium lg:max-w-40">
              {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          ))}
        </div>
      </div>

      <div role="group" aria-label="Activity categories"
        className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-1 overflow-x-auto border-b border-[var(--border)] px-4 py-1 md:mx-0 md:px-0 lg:flex-wrap">
        {categoryOptions.map((category) => {
          const active = categorySlug === category.slug;
          return (
            <button key={category.id} type="button" aria-pressed={active}
              onClick={() => {
                if (active && !category.slug) return;
                setCategorySlug(active ? "" : category.slug);
              }}
              className={`inline-flex min-h-11 shrink-0 snap-start items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold focus-visible:outline-offset-[-2px] active:bg-[var(--surface-tint)] ${
                active ? "bg-[var(--accent-soft)] text-[var(--accent)]" : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
              }`}>
              {category.slug
                ? <InterestIcon name={category.name} className="size-4 shrink-0" />
                : <Compass className="size-4 shrink-0" weight={active ? "fill" : "regular"} aria-hidden="true" />}
              {category.name}
            </button>
          );
        })}
      </div>

      {/* Mutually Exclusive Content States: Loading | Error | Empty | Success */}
      {loadState === "loading" && (
        <div
          role="status"
          aria-label="Loading experiences"
          className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
        >
          <div className="col-span-full empty:hidden"><SlowLoadingNote /></div>
          {[1, 2, 3].map((idx) => (
            <div key={idx} className="grid gap-3">
              <div className="aspect-[4/3] w-full animate-pulse rounded-xl bg-[var(--surface-subtle)]" />
              <div className="h-3.5 w-32 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
              <div className="h-5 w-3/4 animate-pulse rounded-lg bg-[var(--surface-tint)]" />
            </div>
          ))}
        </div>
      )}

      {loadState === "error" && (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-5 sm:flex-row sm:items-center"
        >
          <div className="flex items-start gap-3">
            <WarningCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger)]" weight="fill" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-[var(--ink)]">Could not load experiences</p>
              <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">{error}</p>
            </div>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              void feed.refetch();
            }}
          >
            <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {loadState === "success" && items.length === 0 && (
        <div className="flex flex-col items-start gap-3 py-6 sm:py-8">
          <div className="grid gap-1.5">
            <h2 className="text-lg font-bold text-[var(--ink)] sm:text-xl">
              {hasAnyCustomFilter
                ? "No plans match your filters"
                : activeTownName
                ? `No plans in ${activeTownName} yet`
                : "No upcoming plans"}
            </h2>
            <p className="max-w-md text-sm text-[var(--ink-secondary)]">
              {hasAnyCustomFilter
                ? "Clear filters to see more plans."
                : activeTownName ? "Try another town or host a plan." : "Host the first plan."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {hasAnyCustomFilter ? (
              <Button type="button" variant="secondary" size="md" onClick={resetAllFilters}>
                Reset filters
              </Button>
            ) : (
              <Link
                href="/home/host"
                className={buttonClasses({ variant: "primary", size: "md" })}
              >
                Host an activity
              </Link>
            )}
            {mode === "discover" && locationId !== "" && (
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => {
                  setLocationId("");
                }}
              >
                Browse all towns
              </Button>
            )}
          </div>
        </div>
      )}

      {loadState === "success" && items.length > 0 && (
        <div
          aria-busy={feed.isPlaceholderData || undefined}
          className={`grid gap-3 transition-opacity duration-200 md:gap-5 ${feed.isPlaceholderData ? "opacity-60" : ""}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 text-xs font-medium text-[var(--ink-secondary)]">
            <span>
              {total} upcoming {total === 1 ? "plan" : "plans"}
            </span>
            {hasAnyCustomFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="min-h-11 font-semibold text-[var(--ink)] underline decoration-[var(--border-strong)] underline-offset-4"
              >
                Clear filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((exp, index) => (
              <LiveExperienceCard
                key={exp.id}
                experience={exp}
                eager={index === 0}
                saving={Boolean(savingIds[exp.id])}
                onToggleSave={handleToggleSave}
              />
            ))}
          </div>

          {moreError && <p role="alert" className="text-sm text-[var(--danger)]">{moreError}</p>}
          {hasMore && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                busy={loadingMore}
                onClick={loadMore}
              >
                {loadingMore ? "Loading..." : moreError ? "Retry" : "Show more"}
              </Button>
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {sheetOpen && (
          <Modal aria-labelledby="filter-sheet-title" onDismiss={() => setSheetOpen(false)} className="flex items-end justify-center md:items-center md:p-4">
            <motion.div
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0 }}
              onClick={() => setSheetOpen(false)}
              className="absolute inset-0 bg-black/45"
            />
            <motion.div
              initial={reduce ? false : { y: 24, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduce ? undefined : { y: 24, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.18 }}
              className="relative flex max-h-[calc(100dvh-var(--safe-area-top)-1rem)] w-full max-w-md flex-col rounded-t-2xl border border-[var(--border)] bg-[var(--surface)] md:rounded-2xl"
            >
              <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-1.5">
                <h2 id="filter-sheet-title" className="text-base font-bold">Filters &amp; sort</h2>
                <button type="button" aria-label="Close filters" onClick={() => setSheetOpen(false)}
                  className="flex size-11 shrink-0 items-center justify-center rounded-lg hover:bg-[var(--surface-subtle)]">
                  <X className="size-5" aria-hidden="true" />
                </button>
              </div>
              <div className="grid min-h-0 gap-3 overflow-y-auto overscroll-contain px-4 py-4">
                {filterFields.map((field) => (
                  <label key={field.label} className="grid min-w-0 gap-1.5 text-sm font-semibold">
                    {field.label}
                    <select value={field.draft} onChange={(event) => field.stage(event.target.value)} className={inputBaseClasses}>
                      {field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                    </select>
                  </label>
                ))}
              </div>
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] px-4 pt-2 pb-[calc(0.5rem+var(--safe-area-bottom))]">
                <Button type="button" variant="ghost" onClick={() => {
                  setDraftLocationId(defaultTownId);
                  setDraftType("");
                  setDraftTimeframe("upcoming");
                  setDraftSort("upcoming");
                }}>
                  Reset
                </Button>
                <Button type="button" onClick={applyFilterSheet}>Show results</Button>
              </div>
            </motion.div>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowCounterClockwise,
  Compass,
  MagnifyingGlass,
  SlidersHorizontal,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { Button, buttonClasses } from "@/components/ui/button";
import { LiveExperienceCard } from "@/components/features/experience-card";
import { InterestIcon } from "@/lib/interests";
import { Z_INDEX } from "@/lib/z-index";
import {
  getCategories,
  getPublicLocations,
  listPublicExperiences,
  saveExperience,
  unsaveExperience,
} from "@/services/experiences";
import type {
  CategoryOption,
  ExperienceType,
  LocationOption,
  PublicExperience,
} from "@/types/experience";
import type { Profile } from "@/types/profile";

type TimeframeValue = "upcoming" | "today" | "week" | "month";
type SortValue = "upcoming" | "newest";
type LoadState = "loading" | "error" | "success";

const timeframeOptions: { value: TimeframeValue; label: string }[] = [
  { value: "upcoming", label: "Any upcoming" },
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
  { value: "newest", label: "Recently added" },
];

export function ExperienceBrowser({
  mode,
  profile,
}: {
  mode: "discover" | "explore";
  profile: Profile;
}) {
  const reduce = useReducedMotion();
  const defaultTownId = mode === "discover" ? profile.location?.id ?? "" : "";

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);

  const [locationId, setLocationId] = useState(defaultTownId);
  const [categorySlug, setCategorySlug] = useState("");
  const [typeFilter, setTypeFilter] = useState<ExperienceType | "">("");
  const [timeframe, setTimeframe] = useState<TimeframeValue>("upcoming");
  const [sort, setSort] = useState<SortValue>("upcoming");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Mobile filter sheet staged state
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draftLocationId, setDraftLocationId] = useState(defaultTownId);
  const [draftType, setDraftType] = useState<ExperienceType | "">("");
  const [draftTimeframe, setDraftTimeframe] = useState<TimeframeValue>("upcoming");
  const [draftSort, setDraftSort] = useState<SortValue>("upcoming");

  const [items, setItems] = useState<PublicExperience[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([getCategories(), getPublicLocations()])
      .then(([cats, locs]) => {
        if (!active) return;
        setCategories(cats);
        setLocations(locs);
      })
      .catch(() => {
        // Catalog failure does not hide main feed errors.
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 260);
    return () => clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [sheetOpen]);

  useEffect(() => {
    let active = true;
    listPublicExperiences(
      {
        locationId: locationId || undefined,
        category: categorySlug || undefined,
        type: typeFilter || undefined,
        q: searchQuery || undefined,
        timeframe,
        sort,
        page: 1,
        limit: 12,
      },
      true,
    )
      .then((res) => {
        if (!active) return;
        setItems(res.items);
        setPage(res.pagination.page);
        setTotal(res.pagination.total);
        setHasMore(res.pagination.hasMore);
        setError("");
        setLoadState("success");
      })
      .catch((err) => {
        if (!active) return;
        setItems([]);
        setError(err instanceof Error ? err.message : "Unable to load experiences right now.");
        setLoadState("error");
      });
    return () => {
      active = false;
    };
  }, [locationId, categorySlug, typeFilter, searchQuery, timeframe, sort, reloadTick]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const res = await listPublicExperiences(
        {
          locationId: locationId || undefined,
          category: categorySlug || undefined,
          type: typeFilter || undefined,
          q: searchQuery || undefined,
          timeframe,
          sort,
          page: page + 1,
          limit: 12,
        },
        true,
      );
      setItems((prev) => [...prev, ...res.items]);
      setPage(res.pagination.page);
      setTotal(res.pagination.total);
      setHasMore(res.pagination.hasMore);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load more experiences.");
      setLoadState("error");
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, locationId, categorySlug, typeFilter, searchQuery, timeframe, sort, page]);

  async function handleToggleSave(experience: PublicExperience) {
    if (savingIds[experience.id]) return;
    const nextSaved = !experience.isSaved;
    setSavingIds((prev) => ({ ...prev, [experience.id]: true }));
    setItems((prev) =>
      prev.map((item) => (item.id === experience.id ? { ...item, isSaved: nextSaved } : item)),
    );
    try {
      if (nextSaved) {
        await saveExperience(experience.id);
      } else {
        await unsaveExperience(experience.id);
      }
    } catch {
      setItems((prev) =>
        prev.map((item) => (item.id === experience.id ? { ...item, isSaved: !nextSaved } : item)),
      );
    } finally {
      setSavingIds((prev) => {
        const next = { ...prev };
        delete next[experience.id];
        return next;
      });
    }
  }

  function openFilterSheet() {
    setDraftLocationId(locationId);
    setDraftType(typeFilter);
    setDraftTimeframe(timeframe);
    setDraftSort(sort);
    setSheetOpen(true);
  }

  function applyFilterSheet() {
    setLoadState("loading");
    setLocationId(draftLocationId);
    setTypeFilter(draftType);
    setTimeframe(draftTimeframe);
    setSort(draftSort);
    setSheetOpen(false);
  }

  function resetAllFilters() {
    setLoadState("loading");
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

  const desktopSelectClass =
    "h-10 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)] transition-colors hover:border-[var(--border-strong)] focus:border-[var(--accent)] focus:outline-none";

  return (
    <div className="grid gap-5 md:gap-6">
      {/* Compact Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-[-0.03em] text-[var(--ink)] sm:text-3xl">
            {mode === "discover"
              ? activeTownName
                ? `In ${activeTownName}`
                : "Discover"
              : "Explore"}
          </h1>
          <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">
            {mode === "discover"
              ? "Upcoming plans around your town"
              : "Browse upcoming plans across North Bengal"}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {mode === "discover" && locationId !== "" && (
            <button
              type="button"
              onClick={() => {
                setLoadState("loading");
                setLocationId("");
              }}
              className="shrink-0 text-xs font-semibold text-[var(--ink-secondary)] underline decoration-[var(--border-strong)] underline-offset-4 transition-colors hover:text-[var(--ink)]"
            >
              All towns
            </button>
          )}
          <div className="inline-flex rounded-full border border-[var(--border)] bg-[var(--surface-subtle)] p-0.5 text-xs font-semibold md:hidden">
            <Link
              href="/home/discover"
              className={`rounded-full px-3 py-1.5 transition-colors ${
                mode === "discover"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              Nearby
            </Link>
            <Link
              href="/home/explore"
              className={`rounded-full px-3 py-1.5 transition-colors ${
                mode === "explore"
                  ? "bg-[var(--surface)] text-[var(--ink)] shadow-xs"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              Explore
            </Link>
          </div>
        </div>
      </div>

      {/* Search + Mobile Filter Trigger / Desktop Controls */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-2 md:flex-1 md:max-w-sm">
          <div className="relative flex-1">
            <MagnifyingGlass
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
              weight="regular"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search experiences"
              placeholder="Search rides, jams, trails..."
              value={searchInput}
              onChange={(e) => {
                setLoadState("loading");
                setSearchInput(e.target.value);
              }}
              className="h-11 w-full rounded-full border border-[var(--border)] bg-[var(--surface)] pl-10 pr-4 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--accent)] focus:outline-none focus:ring-2 focus:ring-[var(--accent-soft)] md:h-10"
            />
          </div>

          <button
            type="button"
            onClick={openFilterSheet}
            aria-label="Open filters"
            className={`relative inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-sm font-semibold transition-colors active:scale-[0.97] md:hidden ${
              activeFilterCount > 0
                ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]"
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" weight="regular" aria-hidden="true" />
            <span>Filters</span>
            {activeFilterCount > 0 && (
              <span className="font-mono text-xs opacity-90">({activeFilterCount})</span>
            )}
          </button>
        </div>

        <div className="hidden items-center gap-2 md:flex">
          <select
            aria-label="Filter by town"
            value={locationId}
            onChange={(e) => {
              setLoadState("loading");
              setLocationId(e.target.value);
            }}
            className={desktopSelectClass}
          >
            <option value="">All towns</option>
            {locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                {loc.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by experience format"
            value={typeFilter}
            onChange={(e) => {
              setLoadState("loading");
              setTypeFilter(e.target.value as ExperienceType | "");
            }}
            className={desktopSelectClass}
          >
            {formatOptions.map((opt) => (
              <option key={opt.label} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by date"
            value={timeframe}
            onChange={(e) => {
              setLoadState("loading");
              setTimeframe(e.target.value as TimeframeValue);
            }}
            className={desktopSelectClass}
          >
            {timeframeOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort experiences"
            value={sort}
            onChange={(e) => {
              setLoadState("loading");
              setSort(e.target.value as SortValue);
            }}
            className={desktopSelectClass}
          >
            {sortOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Horizontally Scrollable Category Rail */}
      <div
        role="tablist"
        aria-label="Activity categories"
        className="no-scrollbar -mx-4 flex snap-x gap-2 overflow-x-auto px-4 py-0.5 sm:mx-0 sm:px-0 md:flex-wrap"
      >
        <button
          type="button"
          role="tab"
          aria-selected={categorySlug === ""}
          onClick={() => {
            setLoadState("loading");
            setCategorySlug("");
          }}
          className={`inline-flex h-9 shrink-0 snap-start items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors active:scale-[0.97] ${
            categorySlug === ""
              ? "bg-[var(--ink)] text-[var(--canvas)]"
              : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
          }`}
        >
          <Compass className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
          <span>All</span>
        </button>

        {categories.map((cat) => {
          const active = categorySlug === cat.slug;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setLoadState("loading");
                setCategorySlug(active ? "" : cat.slug);
              }}
              className={`inline-flex h-9 shrink-0 snap-start items-center gap-1.5 rounded-full px-3.5 text-[13px] font-semibold transition-colors active:scale-[0.97] ${
                active
                  ? "bg-[var(--ink)] text-[var(--canvas)]"
                  : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
              }`}
            >
              <InterestIcon
                name={cat.name}
                className={`h-3.5 w-3.5 ${active ? "text-[var(--accent)]" : "text-[var(--ink-muted)]"}`}
              />
              <span>{cat.name}</span>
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
          {[1, 2, 3, 4, 5, 6].map((idx) => (
            <div key={idx} className="grid gap-3">
              <div className="aspect-[4/3] w-full animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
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
              setError("");
              setLoadState("loading");
              setReloadTick((n) => n + 1);
            }}
          >
            <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
            <span>Retry</span>
          </Button>
        </div>
      )}

      {loadState === "success" && items.length === 0 && (
        <div className="flex flex-col items-start gap-4 border-t border-[var(--border)] py-10 sm:items-center sm:py-14 sm:text-center">
          <div className="grid gap-1.5">
            <h2 className="text-lg font-bold text-[var(--ink)] sm:text-xl">
              {hasAnyCustomFilter
                ? "No experiences match these filters"
                : activeTownName
                ? `Nothing planned in ${activeTownName} yet`
                : "No upcoming experiences yet"}
            </h2>
            <p className="max-w-md text-sm text-[var(--ink-secondary)]">
              {hasAnyCustomFilter
                ? "Try clearing a filter or broadening your town selection."
                : "Be the first in your town to put something on the calendar."}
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
                  setLoadState("loading");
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
        <div className="grid gap-6">
          <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
            <span>
              {total} upcoming {total === 1 ? "plan" : "plans"}
              {activeTownName ? ` in ${activeTownName}` : ""}
            </span>
            {hasAnyCustomFilter && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="font-semibold text-[var(--ink)] underline decoration-[var(--border-strong)] underline-offset-4"
              >
                Clear filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((exp) => (
              <LiveExperienceCard
                key={exp.id}
                experience={exp}
                saving={Boolean(savingIds[exp.id])}
                onToggleSave={handleToggleSave}
              />
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <Button
                type="button"
                variant="secondary"
                size="md"
                busy={loadingMore}
                onClick={loadMore}
              >
                {loadingMore ? "Loading..." : "Show more"}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Mobile Filter Bottom Sheet */}
      <AnimatePresence>
        {sheetOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="filter-sheet-title"
            style={{ zIndex: Z_INDEX.mobileDrawer }}
            className="fixed inset-0 md:hidden"
          >
            <motion.div
              initial={reduce ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reduce ? undefined : { opacity: 0 }}
              onClick={() => setSheetOpen(false)}
              className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
            />

            <motion.div
              initial={reduce ? false : { y: "100%" }}
              animate={{ y: 0 }}
              exit={reduce ? undefined : { y: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 36 }}
              className="absolute inset-x-0 bottom-0 flex max-h-[85dvh] flex-col rounded-t-3xl border-t border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-elevated)]"
            >
              <div className="flex items-center justify-center pt-3">
                <span className="h-1 w-10 rounded-full bg-[var(--border-strong)]" aria-hidden="true" />
              </div>

              <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-3.5">
                <h2 id="filter-sheet-title" className="text-base font-bold text-[var(--ink)]">
                  Filters &amp; sort
                </h2>
                <button
                  type="button"
                  aria-label="Close filters"
                  onClick={() => setSheetOpen(false)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface-subtle)] text-[var(--ink)]"
                >
                  <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                </button>
              </div>

              <div className="grid gap-6 overflow-y-auto px-5 py-5">
                <div className="grid gap-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                    Town
                  </span>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setDraftLocationId("")}
                      className={`h-9 rounded-full border px-3.5 text-sm font-semibold ${
                        draftLocationId === ""
                          ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]"
                          : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]"
                      }`}
                    >
                      All towns
                    </button>
                    {locations.map((loc) => (
                      <button
                        key={loc.id}
                        type="button"
                        onClick={() => setDraftLocationId(loc.id)}
                        className={`h-9 rounded-full border px-3.5 text-sm font-semibold ${
                          draftLocationId === loc.id
                            ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {loc.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                    When
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {timeframeOptions.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDraftTimeframe(opt.value)}
                        className={`h-9 rounded-full border px-3.5 text-sm font-semibold ${
                          draftTimeframe === opt.value
                            ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                    Format
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {formatOptions.map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => setDraftType(opt.value)}
                        className={`h-9 rounded-full border px-3.5 text-sm font-semibold ${
                          draftType === opt.value
                            ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-2.5">
                  <span className="text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                    Sort by
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {sortOptions.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setDraftSort(opt.value)}
                        className={`h-9 rounded-full border px-3.5 text-sm font-semibold ${
                          draftSort === opt.value
                            ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--canvas)]"
                            : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
                <Button
                  type="button"
                  variant="ghost"
                  size="md"
                  onClick={() => {
                    setDraftLocationId(defaultTownId);
                    setDraftType("");
                    setDraftTimeframe("upcoming");
                    setDraftSort("upcoming");
                  }}
                >
                  Reset
                </Button>
                <Button type="button" variant="primary" size="md" onClick={applyFilterSheet}>
                  Show results
                </Button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

"use client";

import { Modal } from "@/components/ui/modal";
import Image from "next/image";
import { AuthorizedMediaImage } from "@/components/ui/authorized-media-image";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  ArrowCounterClockwise,
  ArrowSquareOut,
  Lock,
  MagnifyingGlass,
  MapPin,
  Plus,
  SlidersHorizontal,
  UsersThree,
  WarningCircle,
  X,
} from "@phosphor-icons/react";
import { CommunityCard } from "@/components/features/community-card";
import { Button, buttonClasses } from "@/components/ui/button";
import { InterestIcon } from "@/lib/interests";
import { listCommunities, listMyCommunities } from "@/services/communities";
import { getCategories, getPublicLocations, resolveApiMediaUrl } from "@/services/experiences";
import type {
  CommunitySummary,
  CommunityVisibility,
  MyCommunityItem,
} from "@/types/community";
import type { CategoryOption, LocationOption } from "@/types/experience";
import type { Profile } from "@/types/profile";

type LoadState = "loading" | "error" | "success";
type TopTab = "discover" | "mine";
type MineFilter = "all" | "owned" | "moderating" | "joined" | "pending";
type SortValue = "members" | "newest";

const mineFilters: { id: MineFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "owned", label: "Owned" },
  { id: "moderating", label: "Moderating" },
  { id: "joined", label: "Joined" },
  { id: "pending", label: "Pending" },
];

export function MemberCommunities({ profile }: { profile: Profile }) {
  const reduce = useReducedMotion();
  const defaultTownId = profile.location?.id ?? "";

  const [tab, setTab] = useState<TopTab>("discover");
  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [locations, setLocations] = useState<LocationOption[]>([]);

  // Discover state
  const [locationId, setLocationId] = useState(defaultTownId);
  const [categorySlug, setCategorySlug] = useState("");
  const [visibility, setVisibility] = useState<CommunityVisibility | "">("");
  const [sort, setSort] = useState<SortValue>("members");
  const [searchInput, setSearchInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draftLocationId, setDraftLocationId] = useState(defaultTownId);
  const [draftVisibility, setDraftVisibility] = useState<CommunityVisibility | "">("");
  const [draftSort, setDraftSort] = useState<SortValue>("members");

  const [discoverItems, setDiscoverItems] = useState<CommunitySummary[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [discoverState, setDiscoverState] = useState<LoadState>("loading");
  const [loadingMore, setLoadingMore] = useState(false);
  const [discoverError, setDiscoverError] = useState("");
  const [discoverTick, setDiscoverTick] = useState(0);

  // My communities state
  const [mineFilter, setMineFilter] = useState<MineFilter>("all");
  const [mineItems, setMineItems] = useState<MyCommunityItem[]>([]);
  const [mineState, setMineState] = useState<LoadState>("loading");
  const [mineError, setMineError] = useState("");
  const [mineTick, setMineTick] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([getCategories(), getPublicLocations()])
      .then(([cats, locs]) => {
        if (!active) return;
        setCategories(cats);
        setLocations(locs);
      })
      .catch(() => {
        // Non-blocking catalog metadata
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const query = searchInput.trim();
    if (query === searchQuery) return;
    const timer = setTimeout(() => {
      setDiscoverState("loading");
      setSearchQuery(query);
    }, 260);
    return () => clearTimeout(timer);
  }, [searchInput, searchQuery]);

  useEffect(() => {
    if (tab !== "discover") return;
    let active = true;
    listCommunities(
      {
        locationId: locationId || undefined,
        category: categorySlug || undefined,
        visibility: visibility || undefined,
        q: searchQuery || undefined,
        sort,
        page: 1,
        limit: 12,
      },
      true
    )
      .then((res) => {
        if (!active) return;
        setDiscoverItems(res.items);
        setPage(res.pagination.page);
        setTotal(res.pagination.total);
        setHasMore(res.pagination.hasMore);
        setDiscoverError("");
        setDiscoverState("success");
      })
      .catch((err) => {
        if (!active) return;
        setDiscoverItems([]);
        setDiscoverError(err instanceof Error ? err.message : "Could not load communities.");
        setDiscoverState("error");
      });
    return () => {
      active = false;
    };
  }, [tab, locationId, categorySlug, visibility, sort, searchQuery, discoverTick]);

  useEffect(() => {
    if (tab !== "mine") return;
    let active = true;
    listMyCommunities(mineFilter)
      .then((items) => {
        if (!active) return;
        setMineItems(items);
        setMineError("");
        setMineState("success");
      })
      .catch((err) => {
        if (!active) return;
        setMineItems([]);
        setMineError(err instanceof Error ? err.message : "Could not load your communities.");
        setMineState("error");
      });
    return () => {
      active = false;
    };
  }, [tab, mineFilter, mineTick]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const res = await listCommunities(
        {
          locationId: locationId || undefined,
          category: categorySlug || undefined,
          visibility: visibility || undefined,
          q: searchQuery || undefined,
          sort,
          page: page + 1,
          limit: 12,
        },
        true
      );
      setDiscoverItems((prev) => [...prev, ...res.items]);
      setPage(res.pagination.page);
      setTotal(res.pagination.total);
      setHasMore(res.pagination.hasMore);
    } catch (err) {
      setDiscoverError(err instanceof Error ? err.message : "Unable to load more communities.");
      setDiscoverState("error");
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, locationId, categorySlug, visibility, sort, searchQuery, page]);

  function openFilterSheet() {
    setDraftLocationId(locationId);
    setDraftVisibility(visibility);
    setDraftSort(sort);
    setSheetOpen(true);
  }

  function applyFilterSheet() {
    if (locationId !== draftLocationId || visibility !== draftVisibility || sort !== draftSort) setDiscoverState("loading");
    setLocationId(draftLocationId);
    setVisibility(draftVisibility);
    setSort(draftSort);
    setSheetOpen(false);
  }

  function resetDiscoverFilters() {
    setDiscoverState("loading");
    setLocationId("");
    setCategorySlug("");
    setVisibility("");
    setSort("members");
    setSearchInput("");
    setSearchQuery("");
  }

  const activeTownName =
    locations.find((l) => l.id === locationId)?.name ??
    (locationId === profile.location?.id ? profile.location?.name : undefined);
  const activeFilterCount =
    (visibility ? 1 : 0) + (sort !== "members" ? 1 : 0) + (locationId !== defaultTownId ? 1 : 0);
  const hasCustomFilter =
    Boolean(locationId) || Boolean(categorySlug) || Boolean(visibility) || Boolean(searchQuery);

  return (
    <div className="grid gap-5 md:gap-6">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--ink)] sm:text-3xl">
            Communities
          </h1>
        </div>

        <Link
          href="/communities/new"
          className={buttonClasses({ variant: "primary", size: "sm" })}
        >
          <Plus className="h-4 w-4" weight="bold" aria-hidden="true" />
          <span>Create club</span>
        </Link>
      </div>

      {/* Top Tabs: Discover / My communities */}
      <div role="tablist" aria-label="Community views" className="flex border-b border-[var(--border)]">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "discover"}
          onClick={() => {
            if (tab !== "discover") {
              setDiscoverState("loading");
              setTab("discover");
            }
          }}
          className={`relative min-h-[44px] px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "discover"
              ? "text-[var(--ink)]"
              : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
          }`}
        >
          <span>Discover</span>
          {tab === "discover" && (
            <span
              aria-hidden="true"
              className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[var(--accent)]"
            />
          )}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={tab === "mine"}
          onClick={() => {
            if (tab !== "mine") {
              setMineState("loading");
              setTab("mine");
            }
          }}
          className={`relative min-h-[44px] px-4 py-2.5 text-sm font-semibold transition-colors ${
            tab === "mine"
              ? "text-[var(--ink)]"
              : "text-[var(--ink-muted)] hover:text-[var(--ink-secondary)]"
          }`}
        >
          <span>My communities</span>
          {tab === "mine" && (
            <span
              aria-hidden="true"
              className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-[var(--accent)]"
            />
          )}
        </button>
      </div>

      {/* TAB 1: DISCOVER */}
      {tab === "discover" && (
        <div className="grid gap-5">
          {/* Search + Filters */}
          <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div className="flex min-w-0 items-center gap-2 md:flex-1">
              <div className="relative min-w-0 flex-1">
                <MagnifyingGlass
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                  weight="regular"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Search communities"
                  value={searchInput}
                  onChange={(e) => {
                    setSearchInput(e.target.value);
                  }}
                  placeholder="Find a club"
                  className="h-11 w-full min-w-0 rounded-xl border border-[var(--border-control)] bg-[var(--surface)] pl-10 pr-11 text-base md:text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] transition-colors focus:border-[var(--accent)] focus:outline-none md:h-10"
                />
                {searchInput && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      if (searchQuery) setDiscoverState("loading");
                      setSearchInput("");
                      setSearchQuery("");
                    }}
                    className="absolute right-0 top-1/2 flex size-11 -translate-y-1/2 items-center justify-center rounded-full text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  >
                    <X className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={openFilterSheet}
                aria-label="Filters"
                className="relative inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl border border-[var(--border-control)] bg-[var(--surface)] px-3.5 text-sm font-semibold text-[var(--ink)] md:hidden"
              >
                <SlidersHorizontal className="h-4 w-4" weight="regular" aria-hidden="true" />
                <span>Filters</span>
                {activeFilterCount > 0 && (
                  <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[10px] font-bold text-[var(--accent-ink)]">
                    {activeFilterCount}
                  </span>
                )}
              </button>
            </div>

            <div className="hidden items-center gap-2 md:flex">
              <select
                aria-label="Town"
                value={locationId}
                onChange={(e) => {
                  setDiscoverState("loading");
                  setLocationId(e.target.value);
                }}
                className="h-10 max-w-40 rounded-xl border border-[var(--border-control)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)]"
              >
                <option value="">All towns</option>
                {locations.map((loc) => (
                  <option key={loc.id} value={loc.id}>
                    {loc.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Visibility"
                value={visibility}
                onChange={(e) => {
                  setDiscoverState("loading");
                  setVisibility(e.target.value as CommunityVisibility | "");
                }}
                className="h-10 max-w-40 rounded-xl border border-[var(--border-control)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)]"
              >
                <option value="">All clubs</option>
                <option value="PUBLIC">Public</option>
                <option value="PRIVATE">Private</option>
              </select>

              <select
                aria-label="Sort communities"
                value={sort}
                onChange={(e) => {
                  setDiscoverState("loading");
                  setSort(e.target.value as SortValue);
                }}
                className="h-10 max-w-40 rounded-xl border border-[var(--border-control)] bg-[var(--surface)] px-3.5 text-sm font-medium text-[var(--ink)]"
              >
                <option value="members">Most members</option>
                <option value="newest">Newest</option>
              </select>
            </div>
          </div>

          {/* Horizontally Scrollable Category Strip */}
          {categories.length > 0 && (
            <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-1 overflow-x-auto px-4 py-1 md:mx-0 md:px-0">
              <button
                type="button"
                onClick={() => {
                  if (categorySlug) setDiscoverState("loading");
                  setCategorySlug("");
                }}
                className={`inline-flex min-h-11 shrink-0 snap-start items-center focus-visible:outline-offset-[-2px] rounded-lg px-2.5 text-sm font-semibold transition-colors ${
                  categorySlug === ""
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                All
              </button>
              {categories.map((cat) => {
                const active = categorySlug === cat.slug;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setDiscoverState("loading");
                      setCategorySlug(active ? "" : cat.slug);
                    }}
                    className={`inline-flex min-h-11 shrink-0 snap-start items-center focus-visible:outline-offset-[-2px] gap-1.5 rounded-lg px-2.5 text-sm font-semibold transition-colors ${
                      active
                        ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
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
          )}

          {discoverState === "loading" && (
            <div
              className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3"
              role="status"
              aria-label="Loading communities"
            >
              {[1, 2, 3].map((n) => (
                <div key={n} className="grid gap-3">
                  <div className="aspect-[4/3] w-full animate-pulse rounded-2xl bg-[var(--surface-subtle)]" />
                  <div className="h-4 w-28 animate-pulse rounded bg-[var(--surface-subtle)]" />
                  <div className="h-5 w-48 animate-pulse rounded bg-[var(--surface-tint)]" />
                </div>
              ))}
            </div>
          )}

          {discoverState === "error" && (
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-5 sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-3">
                <WarningCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger)]" weight="fill" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-[var(--ink)]">Could not load communities</p>
                  <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">{discoverError}</p>
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDiscoverError("");
                  setDiscoverState("loading");
                  setDiscoverTick((n) => n + 1);
                }}
              >
                <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            </div>
          )}

          {discoverState === "success" && discoverItems.length === 0 && (
            <div className="flex flex-col items-start gap-3 border-t border-[var(--border)] py-6 sm:py-9">
              <div className="flex items-center text-[var(--ink-muted)]">
                <UsersThree className="h-5 w-5" weight="regular" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">
                  {hasCustomFilter ? "No matching communities" : "No communities yet"}
                </h2>
                <p className="mt-1 max-w-md text-sm text-[var(--ink-secondary)]">
                  {hasCustomFilter
                    ? "Try clearing your town or category filter to discover nearby clubs."
                    : "Start a local club around your favorite activity and invite neighbors to join."}
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {hasCustomFilter && (
                  <Button type="button" variant="secondary" size="md" onClick={resetDiscoverFilters}>
                    Reset filters
                  </Button>
                )}
                <Link
                  href="/communities/new"
                  className={buttonClasses({ variant: "primary", size: "md" })}
                >
                  Create a community
                </Link>
              </div>
            </div>
          )}

          {discoverState === "success" && discoverItems.length > 0 && (
            <div className="grid gap-6">
              <div className="flex items-center justify-between text-xs font-medium text-[var(--ink-muted)]">
                <span>
                  {total} {total === 1 ? "community" : "communities"}
                  {activeTownName ? ` in ${activeTownName}` : ""}
                </span>
                {hasCustomFilter && (
                  <button
                    type="button"
                    onClick={resetDiscoverFilters}
                    className="font-semibold text-[var(--ink)] underline decoration-[var(--border-strong)] underline-offset-4"
                  >
                    Show all
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
                {discoverItems.map((c) => (
                  <CommunityCard key={c.id} community={c} />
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
        </div>
      )}

      {/* TAB 2: MY COMMUNITIES */}
      {tab === "mine" && (
        <div className="grid gap-5">
          <div className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-1 overflow-x-auto px-4 py-1 md:mx-0 md:px-0">
            {mineFilters.map((f) => {
              const active = mineFilter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    if (f.id !== mineFilter) {
                      setMineState("loading");
                      setMineFilter(f.id);
                    }
                  }}
                  className={`inline-flex min-h-11 shrink-0 snap-start items-center focus-visible:outline-offset-[-2px] rounded-lg px-2.5 text-sm font-semibold transition-colors ${
                    active
                      ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "text-[var(--ink-secondary)] hover:bg-[var(--surface-subtle)]"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {mineState === "loading" && (
            <div className="divide-y divide-[var(--border)]" role="status" aria-label="Loading your communities">
              {[1, 2, 3].map((row) => (
                <div key={row} className="flex items-center gap-4 py-4">
                  <div className="h-14 w-14 shrink-0 animate-pulse rounded-full bg-[var(--surface-subtle)]" />
                  <div className="grid flex-1 gap-2">
                    <div className="h-4 w-40 animate-pulse rounded bg-[var(--surface-tint)]" />
                    <div className="h-3.5 w-28 animate-pulse rounded bg-[var(--surface-subtle)]" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {mineState === "error" && (
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-[var(--danger)]/25 bg-[var(--danger-soft)] p-5 sm:flex-row sm:items-center"
            >
              <div className="flex items-start gap-3">
                <WarningCircle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--danger)]" weight="fill" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold text-[var(--ink)]">Could not load your communities</p>
                  <p className="mt-0.5 text-sm text-[var(--ink-secondary)]">{mineError}</p>
                </div>
              </div>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => {
                  setMineError("");
                  setMineState("loading");
                  setMineTick((n) => n + 1);
                }}
              >
                <ArrowCounterClockwise className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                <span>Retry</span>
              </Button>
            </div>
          )}

          {mineState === "success" && mineItems.length === 0 && (
            <div className="border-t border-[var(--border)] py-6 sm:py-9">
              <h2 className="text-lg font-bold text-[var(--ink)]">
                {mineFilter === "pending"
                  ? "No pending membership requests"
                  : "No communities here yet"}
              </h2>
              <p className="mt-1.5 text-sm text-[var(--ink-secondary)] sm:mx-auto sm:max-w-md">
                Join an existing club around your town or create a community for your group.
              </p>
              <div className="mt-5 flex flex-wrap justify-start gap-2.5 sm:justify-center">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  onClick={() => {
                    setDiscoverState("loading");
                    setTab("discover");
                  }}
                >
                  Browse clubs
                </Button>
                <Link
                  href="/communities/new"
                  className={buttonClasses({ variant: "primary", size: "md" })}
                >
                  Create club
                </Link>
              </div>
            </div>
          )}

          {mineState === "success" && mineItems.length > 0 && (
            <div className="divide-y divide-[var(--border)] border-t border-[var(--border)]">
              {mineItems.map((club) => {
                const avatarUrl = resolveApiMediaUrl(club.avatarUrl);
                const roleLabel =
                  club.myMembershipStatus === "PENDING"
                    ? "Pending approval"
                    : club.myRole === "OWNER"
                      ? "Owner"
                      : club.myRole === "MODERATOR"
                        ? "Moderator"
                        : "Member";
                const canHostForClub =
                  club.status === "ACTIVE" &&
                  club.myMembershipStatus === "ACTIVE" &&
                  (club.myRole === "OWNER" || club.myRole === "MODERATOR");

                return (
                  <article
                    key={club.id}
                    className="flex flex-col justify-between gap-4 py-4 sm:flex-row sm:items-center"
                  >
                    <div className="flex items-center gap-3.5">
                      <Link
                        href={`/communities/${club.slug}`}
                        className="relative flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-tint)] ring-1 ring-[var(--border)]"
                      >
                        {avatarUrl && club.visibility === "PRIVATE" ? (
                          <AuthorizedMediaImage apiPath={club.avatarUrl} alt="" />
                        ) : avatarUrl ? (
                          <Image unoptimized src={avatarUrl} alt={club.name} fill className="object-cover" />
                        ) : (
                          <InterestIcon
                            name={club.category.name}
                            className="h-6 w-6 text-[var(--accent)]"
                          />
                        )}
                      </Link>

                      <div className="grid min-w-0 gap-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`font-semibold ${
                              club.myMembershipStatus === "PENDING"
                                ? "text-[var(--ink-muted)]"
                                : "text-[var(--accent)]"
                            }`}
                          >
                            {roleLabel}
                          </span>
                          {club.status === "ARCHIVED" && (
                            <>
                              <span aria-hidden="true" className="text-[var(--ink-muted)]">·</span>
                              <span className="font-semibold text-[var(--ink-muted)]">Archived</span>
                            </>
                          )}
                          {typeof club.pendingRequestCount === "number" &&
                            club.pendingRequestCount > 0 && (
                              <>
                                <span aria-hidden="true" className="text-[var(--ink-muted)]">·</span>
                                <span className="font-semibold text-[var(--ink)]">
                                  {club.pendingRequestCount} pending
                                </span>
                              </>
                            )}
                        </div>

                        <Link
                          href={`/communities/${club.slug}`}
                          className="inline-flex min-w-0 items-center gap-1.5 text-base font-bold text-[var(--ink)] hover:text-[var(--accent)]"
                        >
                          <span className="min-w-0 [overflow-wrap:anywhere]">{club.name}</span>
                          {club.visibility === "PRIVATE" && (
                            <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--ink-muted)]" weight="regular" aria-hidden="true" />
                          )}
                        </Link>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--ink-muted)]">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                            {club.location.name}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {club.activeMemberCount}{" "}
                            {club.activeMemberCount === 1 ? "member" : "members"}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                      {canHostForClub && (
                        <Link
                          href={`/home/host?communityId=${club.id}`}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                        >
                          <Plus className="h-3.5 w-3.5" weight="bold" aria-hidden="true" />
                          <span>Host activity</span>
                        </Link>
                      )}
                      <Link
                        href={`/communities/${club.slug}`}
                        className={buttonClasses({ variant: "secondary", size: "sm" })}
                      >
                        <ArrowSquareOut className="h-3.5 w-3.5" weight="regular" aria-hidden="true" />
                        <span>Open</span>
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Mobile Filter Sheet */}
      <AnimatePresence>
        {sheetOpen && (
          <Modal
            onDismiss={() => setSheetOpen(false)}
            aria-labelledby="comm-filter-title"
            className="flex items-end justify-center md:items-center md:p-4"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.16 }}
              onClick={() => setSheetOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px]"
            />
            <motion.div
              initial={reduce ? { opacity: 1 } : { y: 40, opacity: 0.9 }}
              animate={{ y: 0, opacity: 1 }}
              exit={reduce ? { opacity: 0 } : { y: 40, opacity: 0 }}
              transition={{ duration: reduce ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
              className="relative max-h-[90dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-2xl md:rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 id="comm-filter-title" className="text-lg font-bold text-[var(--ink)]">
                  Filter communities
                </h2>
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  aria-label="Close filters"
                  className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-[var(--surface-subtle)]"
                >
                  <X className="h-4 w-4" weight="bold" aria-hidden="true" />
                </button>
              </div>

              <div className="grid gap-4">
                <div className="grid gap-1.5">
                  <label htmlFor="comm-sheet-town" className="text-xs font-semibold text-[var(--ink-secondary)]">
                    Town
                  </label>
                  <select
                    id="comm-sheet-town"
                    value={draftLocationId}
                    onChange={(e) => setDraftLocationId(e.target.value)}
                    className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-control)] bg-[var(--canvas)] px-3 text-base text-[var(--ink)]"
                  >
                    <option value="">All towns</option>
                    {locations.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid gap-1.5">
                  <label htmlFor="comm-sheet-visibility" className="text-xs font-semibold text-[var(--ink-secondary)]">
                    Access
                  </label>
                  <select
                    id="comm-sheet-visibility"
                    value={draftVisibility}
                    onChange={(e) => setDraftVisibility(e.target.value as CommunityVisibility | "")}
                    className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-control)] bg-[var(--canvas)] px-3 text-base text-[var(--ink)]"
                  >
                    <option value="">All clubs</option>
                    <option value="PUBLIC">Public (instant join)</option>
                    <option value="PRIVATE">Private (approval required)</option>
                  </select>
                </div>

                <div className="grid gap-1.5">
                  <label htmlFor="comm-sheet-sort" className="text-xs font-semibold text-[var(--ink-secondary)]">
                    Sort by
                  </label>
                  <select
                    id="comm-sheet-sort"
                    value={draftSort}
                    onChange={(e) => setDraftSort(e.target.value as SortValue)}
                    className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-control)] bg-[var(--canvas)] px-3 text-base text-[var(--ink)]"
                  >
                    <option value="members">Most members</option>
                    <option value="newest">Newest</option>
                  </select>
                </div>

                <div className="mt-2 flex gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    className="flex-1"
                    onClick={() => {
                      setDraftLocationId("");
                      setDraftVisibility("");
                      setDraftSort("members");
                    }}
                  >
                    Clear
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    className="flex-1"
                    onClick={applyFilterSheet}
                  >
                    Apply
                  </Button>
                </div>
              </div>
            </motion.div>
          </Modal>
        )}
      </AnimatePresence>
    </div>
  );
}

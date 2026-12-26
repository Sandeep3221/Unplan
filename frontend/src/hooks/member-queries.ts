import { QueryCache, QueryClient, queryOptions, useQuery, type InfiniteData } from "@tanstack/react-query";
import { createContext, useContext } from "react";
import { account } from "@/services/account";
import { getCategories, getPublicLocations } from "@/services/experiences";
import type { ExperienceListResponse } from "@/types/experience";
import type { Option, Profile } from "@/types/profile";

export const MemberIdentity = createContext("");
export const MemberAccess = createContext<string | null>(null);
export const discoveryFreshMs = 45_000;

export function useMemberIdentity() {
  return useContext(MemberIdentity);
}

export function memberKey(identity: string, ...segments: unknown[]) {
  return ["member", identity, ...segments] as const;
}

export function updateDiscoveryBookmark(client: QueryClient, identity: string, id: string, isSaved: boolean) {
  client.setQueriesData<InfiniteData<ExperienceListResponse>>({ queryKey: memberKey(identity, "discover") }, (data) => data && {
    ...data,
    pages: data.pages.map((page) => ({
      ...page, items: page.items.map((item) => item.id === id ? { ...item, isSaved } : item),
    })),
  });
}

export const categoriesQuery = queryOptions({
  queryKey: ["catalog", "categories"], queryFn: ({ signal }) => getCategories(signal), staleTime: 15 * 60_000,
});
export const locationsQuery = queryOptions({
  queryKey: ["catalog", "locations"], queryFn: ({ signal }) => getPublicLocations(signal), staleTime: 15 * 60_000,
});

export const restrictedQuery = {
  gcTime: 0,
  staleTime: 0,
  refetchOnMount: "always",
  meta: { restricted: true },
} as const;

export const memberListQuery = {
  gcTime: 60_000,
  staleTime: 0,
  refetchOnMount: "always",
  meta: { restricted: true },
} as const;

export function useMemberProfile(enabled = true) {
  const identity = useMemberIdentity();
  return useQuery({
    queryKey: memberKey(identity, "profile"),
    queryFn: ({ signal }) => account<Profile>("/me", { signal }),
    enabled,
    staleTime: Infinity,
    gcTime: Infinity,
    refetchOnWindowFocus: "always",
    refetchOnReconnect: "always",
  });
}

export function useProfileOptions() {
  const identity = useMemberIdentity();
  const locations = useQuery(locationsQuery);
  const interests = useQuery({
    queryKey: memberKey(identity, "interests"),
    queryFn: ({ signal }) => account<Option[]>("/interests", { signal }),
    staleTime: 15 * 60_000,
  });
  return {
    data: locations.data && interests.data ? { locations: locations.data, interests: interests.data } : null,
    isError: locations.isError || interests.isError,
    refetch: () => Promise.all([locations.refetch(), interests.refetch()]),
  };
}

const maxRetries = 2;

/** Retries dropped connections and gateway errors, which are common on weak mobile signal. */
function shouldRetry(failures: number, error: Error) {
  if (failures >= maxRetries) return false;
  if ("status" in error) return [502, 503, 504].includes(Number(error.status));
  return error instanceof TypeError;
}

export function createMemberQueryClient(onUnauthorized: () => void) {
  const client = new QueryClient({
    queryCache: new QueryCache({ onError: (error) => {
      if ("status" in error && error.status === 401) onUnauthorized();
    } }),
    defaultOptions: { queries: { retry: shouldRetry, gcTime: 20 * 60_000 } },
  });

  // Mixed discovery results can contain full private records. Drop those pages on departure.
  client.getQueryCache().subscribe((event) => {
    if (event.type === "observerRemoved" && !event.query.getObserversCount() && hasPrivateDiscoveryData(event.query)) {
      client.removeQueries({ queryKey: event.query.queryKey, exact: true });
    }
  });
  return client;
}

export function hasPrivateDiscoveryData(query: { meta?: Record<string, unknown>; state: { data: unknown } }) {
  if (!query.meta?.mixedAccess) return false;
  type Item = {
    community?: { visibility: string } | null;
    experience?: { community?: { visibility: string } | null };
    visibility?: string;
    myMembershipStatus?: string | null;
    coverUrl?: string | null;
    avatarUrl?: string | null;
  };
  const data = query.state.data as { pages?: { items: Item[] }[]; items?: Item[] } | undefined;
  const pages = data?.pages ?? (data?.items ? [{ items: data.items }] : []);
  return pages.some((page) => page.items.some((item) => item.community?.visibility === "PRIVATE" ||
    item.experience?.community?.visibility === "PRIVATE" ||
    (item.visibility === "PRIVATE" && (item.myMembershipStatus === "ACTIVE" || item.coverUrl || item.avatarUrl))));
}

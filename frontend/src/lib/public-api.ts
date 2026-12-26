import { apiBaseUrl } from "@/lib/api";

/**
 * Reads anonymous data for a server-rendered page. Null means the record does not exist.
 * Outages throw, so the page shows a retry screen instead of telling visitors and search
 * engines that the record is gone.
 */
export async function fetchPublicData<T>(path: string): Promise<T | null> {
  const response = await fetch(apiBaseUrl + path, {
    cache: "no-store",
    // A sleeping API host can take most of a minute to start.
    signal: AbortSignal.timeout(55_000),
  });
  if (response.status >= 400 && response.status < 500 && response.status !== 429) return null;
  if (!response.ok) throw new Error(`The API responded with ${response.status}.`);
  const payload = (await response.json()) as { success: boolean; data?: T };
  if (!payload.success || payload.data === undefined) throw new Error("The API response was incomplete.");
  return payload.data;
}

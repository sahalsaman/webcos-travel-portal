import { getBusinessCredentials } from "@/lib/business";

/**
 * Stock photos for AI-generated packages, from the agency's own Unsplash or
 * Pexels key (Settings → Integrations → Stock photos). Unsplash is used first.
 * Unsplash rules: hotlink the returned URL and report each photo used
 * (download_location); credit the photographer where the photo is shown.
 */
export type StockPhoto = { url: string; credit: string; source: "unsplash" | "pexels"; downloadLocation?: string };
type Provider = { source: "unsplash" | "pexels"; key: string };

async function provider(): Promise<Provider | null> {
  const credentials = await getBusinessCredentials();
  const unsplash = credentials.find((item) => item.platform === "UNSPLASH_API")?.apikey?.trim();
  if (unsplash) return { source: "unsplash", key: unsplash };
  const pexels = credentials.find((item) => item.platform === "PEXELS_API")?.apikey?.trim();
  return pexels ? { source: "pexels", key: pexels } : null;
}

async function search(account: Provider, query: string, count: number): Promise<StockPhoto[]> {
  const perPage = Math.min(10, Math.max(1, count));
  if (account.source === "unsplash") {
    const response = await fetch(`https://api.unsplash.com/search/photos?${new URLSearchParams({ query, per_page: String(perPage), orientation: "landscape", content_filter: "high" })}`, { headers: { Authorization: `Client-ID ${account.key}`, "Accept-Version": "v1" }, signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(response.status === 401 ? "The Unsplash access key was refused" : response.status === 403 ? "Unsplash rate limit reached (demo keys allow 50 requests an hour)" : `Unsplash returned ${response.status}`);
    const data = await response.json() as { results?: Array<{ urls?: { regular?: string }; user?: { name?: string }; links?: { download_location?: string } }> };
    return (data.results ?? []).filter((photo) => photo.urls?.regular).map((photo) => ({ url: photo.urls!.regular!, credit: `Photo by ${photo.user?.name || "Unsplash"} on Unsplash`, source: "unsplash" as const, downloadLocation: photo.links?.download_location }));
  }
  const response = await fetch(`https://api.pexels.com/v1/search?${new URLSearchParams({ query, per_page: String(perPage), orientation: "landscape" })}`, { headers: { Authorization: account.key }, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(response.status === 401 ? "The Pexels API key was refused" : response.status === 429 ? "Pexels rate limit reached" : `Pexels returned ${response.status}`);
  const data = await response.json() as { photos?: Array<{ src?: { large?: string }; photographer?: string }> };
  return (data.photos ?? []).filter((photo) => photo.src?.large).map((photo) => ({ url: photo.src!.large!, credit: `Photo by ${photo.photographer || "Pexels"} on Pexels`, source: "pexels" as const }));
}

/** A searcher for one request (searches are cached; failures return no photos and are reported once in `error`). */
export async function stockPhotoSearcher() {
  const account = await provider();
  if (!account) return null;
  const cache = new Map<string, Promise<StockPhoto[]>>();
  const used: StockPhoto[] = [];
  let error = "";
  return {
    source: account.source,
    get error() { return error; },
    async find(query: string, count = 1) {
      const key = `${query.toLowerCase().trim()}|${count}`;
      if (!query.trim()) return [];
      if (!cache.has(key)) cache.set(key, search(account, query, count).catch((reason) => { error ||= reason instanceof Error ? reason.message : "Photo search failed"; return []; }));
      return cache.get(key)!;
    },
    use(photo: StockPhoto) { used.push(photo); return photo.url; },
    /** Unsplash requires a download event for every photo used. */
    async reportUsed() {
      if (account.source !== "unsplash") return;
      await Promise.all(used.filter((photo) => photo.downloadLocation).map((photo) => fetch(photo.downloadLocation!, { headers: { Authorization: `Client-ID ${account.key}` }, signal: AbortSignal.timeout(5_000) }).catch(() => null)));
    },
  };
}

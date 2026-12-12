export type SeasonalPrice = { name: string; startDate?: string; endDate?: string; price: number; offerPrice?: number; agentPrice?: number };

/**
 * Copy: voibee/lib/seasonal-price.ts (keep both the same).
 * Uses month/day ranges every year; a season without dates is the default fallback. */
export function activeSeasonPrice<T extends SeasonalPrice>(seasons: T[] | undefined, on = new Date()) {
  const list = seasons ?? [];
  const key = `${String(on.getMonth() + 1).padStart(2, "0")}-${String(on.getDate()).padStart(2, "0")}`;
  const active = list.find((season) => {
    if (!season.startDate || !season.endDate) return false;
    const start = season.startDate.slice(5);
    const end = season.endDate.slice(5);
    return start <= end ? key >= start && key <= end : key >= start || key <= end;
  }) ?? list.find((season) => !season.startDate || !season.endDate || season.name === "Default");
  if (!active) return null;
  return { ...active, displayPrice: active.offerPrice && active.offerPrice > 0 ? active.offerPrice : active.price };
}

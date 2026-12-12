/**
 * Child and infant pricing for packages and activities. The agency decides
 * how many children / infants travel free and what the others pay: a fixed
 * amount or a % of the adult price. An empty price means "same as an adult".
 * Keep in sync with voibee/lib/child-pricing.ts.
 */
export const FREE_COUNT_OPTIONS = [0, 1, 2, 99] as const;
export const ALL_FREE = 99;
export const freeCountLabel = (count: number) => count >= ALL_FREE ? "All free" : count === 0 ? "None free" : `${count} free`;

export type ChildPolicy = {
  freeChildren?: number | null;
  freeInfants?: number | null;
  childWithBedPrice?: number | null;
  childWithoutBedPrice?: number | null;
  infantPrice?: number | null;
  priceUnit?: "amount" | "percent" | string | null;
};

export type PaxCount = { adults: number; childrenWithBed?: number; childrenWithoutBed?: number; infants?: number };
export type PaxLine = { type: "adult" | "childWithBed" | "childWithoutBed" | "infant"; label: string; count: number; free: number; unitPrice: number; amount: number };

const LABELS: Record<PaxLine["type"], string> = { adult: "Adult", childWithBed: "Child with bed", childWithoutBed: "Child without bed", infant: "Infant" };
const count = (value: unknown) => Math.max(0, Math.floor(Number(value) || 0));

/** Price of one paying traveller of this kind, from the adult price. */
export function unitPrice(adultPrice: number, policy: ChildPolicy | null | undefined, type: PaxLine["type"]) {
  if (type === "adult") return adultPrice;
  const raw = type === "infant" ? policy?.infantPrice : type === "childWithBed" ? policy?.childWithBedPrice : policy?.childWithoutBedPrice;
  if (raw === null || raw === undefined || Number.isNaN(Number(raw))) return adultPrice;
  const value = Math.max(0, Number(raw));
  return Math.round((policy?.priceUnit === "percent" ? (adultPrice * value) / 100 : value) * 100) / 100;
}

/**
 * Package / activity price for a group. Free children go to children without
 * bed first (they share the parents' bed), then children with bed.
 */
export function paxPricing(adultPrice: number, policy: ChildPolicy | null | undefined, pax: PaxCount) {
  let freeChildren = count(policy?.freeChildren);
  const freeInfants = count(policy?.freeInfants);
  const groups: Array<[PaxLine["type"], number]> = [["adult", count(pax.adults)], ["childWithoutBed", count(pax.childrenWithoutBed)], ["childWithBed", count(pax.childrenWithBed)], ["infant", count(pax.infants)]];
  const lines: PaxLine[] = groups.filter(([, n]) => n > 0).map(([type, n]) => {
    let free = 0;
    if (type === "infant") free = Math.min(n, freeInfants);
    else if (type !== "adult") { free = Math.min(n, freeChildren); freeChildren -= free; }
    const price = unitPrice(adultPrice, policy, type);
    return { type, label: LABELS[type], count: n, free, unitPrice: price, amount: Math.round(price * (n - free) * 100) / 100 };
  });
  return { lines, total: Math.round(lines.reduce((sum, line) => sum + line.amount, 0) * 100) / 100, hasDiscount: lines.some((line) => line.type !== "adult" && (line.free > 0 || line.unitPrice !== adultPrice)) };
}

/** Short text for a package / activity page, e.g. "1 child free · Infants free · Child with bed ₹4,000". */
export function childPolicySummary(policy: ChildPolicy | null | undefined, format: (amount: number) => string, kind: "package" | "activity" = "package") {
  if (!policy) return [];
  const price = (value: number | null | undefined) => value === null || value === undefined ? null : policy.priceUnit === "percent" ? `${value}% of adult price` : format(Number(value));
  const parts: string[] = [];
  const kids = count(policy.freeChildren), infants = count(policy.freeInfants);
  if (kids) parts.push(kids >= ALL_FREE ? "Children travel free" : `${kids} child${kids === 1 ? "" : "ren"} free`);
  if (infants) parts.push(infants >= ALL_FREE ? "Infants travel free" : `${infants} infant${infants === 1 ? "" : "s"} free`);
  if (kids < ALL_FREE) {
    const withBed = price(policy.childWithBedPrice), withoutBed = price(policy.childWithoutBedPrice);
    if (withBed) parts.push(`Child with bed ${withBed}`);
    if (withoutBed) parts.push(`${kind === "activity" ? "Child" : "Child without bed"} ${withoutBed}`);
  }
  if (infants < ALL_FREE && price(policy.infantPrice)) parts.push(`Infant ${price(policy.infantPrice)}`);
  return parts;
}

/** An activity's rules as a policy: child price 0 means "same as adult"; children have no bed choice. */
export function activityChildPolicy(activity: { childPrice?: number | null; freeChildren?: number | null; freeInfants?: number | null; infantPrice?: number | null }): ChildPolicy {
  return { freeChildren: activity.freeChildren ?? 0, freeInfants: activity.freeInfants ?? 0, childWithoutBedPrice: Number(activity.childPrice) > 0 ? Number(activity.childPrice) : null, infantPrice: activity.infantPrice ?? null, priceUnit: "amount" };
}

"use client";

import { Trash2 } from "lucide-react";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Select } from "@/components/select";
import { CurrencyCode } from "@/components/currency-code";
import { ALL_FREE, FREE_COUNT_OPTIONS, freeCountLabel } from "@/lib/child-pricing";
import type { ActivityDTO, ChildPolicyDTO, InventoryAssetDTO, ItineraryItem } from "@/types";
import { Button } from "@/components/button";
import { PickerDialog } from "@/components/tenant/picker-dialog";
import { packageAdultPrice, packageFromPrice, type PackageStayDay } from "@/lib/package-pricing";

export const DEFAULT_CHILD_POLICY: Required<ChildPolicyDTO> = { freeChildren: 0, freeInfants: 0, childWithBedPrice: null, childWithoutBedPrice: null, infantPrice: null, priceUnit: "amount" };

const money = (value: number) => `₹${Math.round(value).toLocaleString("en-IN")}`;

/** Children and infants: free counts and what the others pay (₹ or % of the adult price). */
export function ChildPolicyEditor({ value, onChange }: { value: ChildPolicyDTO; onChange: (value: ChildPolicyDTO) => void }) {
  const policy = { ...DEFAULT_CHILD_POLICY, ...value };
  const set = (patch: Partial<ChildPolicyDTO>) => onChange({ ...policy, ...patch });
  const percent = policy.priceUnit === "percent";
  const priceField = (key: "childWithBedPrice" | "childWithoutBedPrice" | "infantPrice", label: string) => (
    <div>
      <Label className="mb-1.5 block">{label} {percent ? "(% of adult)" : <>(<CurrencyCode />)</>}</Label>
      <Input type="number" min={0} max={percent ? 100 : undefined} step="any" value={policy[key] ?? ""} placeholder="Same as adult" onChange={(event) => set({ [key]: event.target.value === "" ? null : Number(event.target.value) })} />
    </div>
  );
  const allChildrenFree = (policy.freeChildren ?? 0) >= ALL_FREE;
  const allInfantsFree = (policy.freeInfants ?? 0) >= ALL_FREE;
  return (
    <section className="sm:col-span-3 rounded-xl border bg-secondary/30 p-4">
      <Label className="text-base">Children &amp; infants</Label>
      <p className="mt-1 text-xs text-muted-foreground">How many travel free per booking and what the others pay. Leave a price empty to charge the adult price. Free children are given to children without a bed first.</p>
      <div className="mt-4 grid gap-4 sm:grid-cols-3">
        <div><Label className="mb-1.5 block">Children free</Label><Select value={String(policy.freeChildren)} onChange={(event) => set({ freeChildren: Number(event.target.value) })}>{FREE_COUNT_OPTIONS.map((count) => <option key={count} value={count}>{count >= ALL_FREE ? "All children free" : freeCountLabel(count)}</option>)}</Select></div>
        <div><Label className="mb-1.5 block">Infants free (under 2)</Label><Select value={String(policy.freeInfants)} onChange={(event) => set({ freeInfants: Number(event.target.value) })}>{FREE_COUNT_OPTIONS.map((count) => <option key={count} value={count}>{count >= ALL_FREE ? "All infants free" : freeCountLabel(count)}</option>)}</Select></div>
        <div><Label className="mb-1.5 block">Prices are</Label><Select value={policy.priceUnit} onChange={(event) => set({ priceUnit: event.target.value as "amount" | "percent" })}><option value="amount">A fixed amount per person</option><option value="percent">A % of the adult price</option></Select></div>
        {!allChildrenFree ? <>{priceField("childWithBedPrice", "Child with bed")}{priceField("childWithoutBedPrice", "Child without bed")}</> : null}
        {!allInfantsFree ? priceField("infantPrice", "Infant") : null}
      </div>
    </section>
  );
}



/** Optional activities travellers can add while booking (season price + the activity's child rules, on the chosen trip day). */
export function AddonActivitiesEditor({ value, onChange, activities, country, days, picking, onPickingChange }: { value: Array<{ activity_id: string; day: number }>; onChange: (value: Array<{ activity_id: string; day: number }>) => void; activities: ActivityDTO[]; country: string; days: number; picking: boolean; onPickingChange: (picking: boolean) => void }) {
  const byId = new Map(activities.map((activity) => [activity._id, activity]));
  const chosen = new Set(value.map((item) => item.activity_id));
  const inCountry = activities.filter((activity) => activity.status !== "inactive" && (!country || (activity.country || "India") === country));
  return (
    <section className="space-y-3">
      {picking ? <PickerDialog title="Select add-on activities" emptyText={`No activities${country ? ` in ${country}` : ""} yet. Add one under Inventory → Activities.`} onClose={() => onPickingChange(false)} items={inCountry.map((activity) => ({ id: activity._id, title: activity.title, subtitle: [activity.destination, activity.duration].filter(Boolean).join(" · ") || undefined, image: activity.images?.[0], meta: chosen.has(activity._id) ? "added" : `₹${Number(activity.basePrice || 0).toLocaleString("en-IN")} / person`, disabled: chosen.has(activity._id) }))} onPick={(id) => { onChange([...value, { activity_id: id, day: 1 }]); onPickingChange(false); }} /> : null}
      {value.length ? <>
        <div><Label className="text-base">Add-on activities</Label><p className="mt-1 text-xs text-muted-foreground">Travellers can add these while booking. They pay the activity&apos;s season price for that day, with its child and infant rules.</p></div>
        <ul className="divide-y rounded-xl border">
          {value.map((item, index) => {
            const activity = byId.get(item.activity_id);
            return <li key={item.activity_id} className="flex flex-wrap items-center gap-3 p-3">
              <span className="min-w-0 flex-1"><b className="block truncate text-sm">{activity?.title ?? "Activity not found"}</b><span className="text-xs text-muted-foreground">{activity ? `${activity.destination} · from ${money(activity.basePrice)} / person` : "It may have been deleted; remove it."}</span></span>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">On day<Input type="number" min={1} max={days} value={item.day} onChange={(event) => onChange(value.map((entry, i) => i === index ? { ...entry, day: Math.min(days, Math.max(1, Number(event.target.value) || 1)) } : entry))} className="h-9 w-20" /></label>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove ${activity?.title ?? "activity"}`} onClick={() => onChange(value.filter((_, i) => i !== index))}><Trash2 className="size-4 text-destructive" /></Button>
            </li>;
          })}
        </ul>
      </> : null}
    </section>
  );
}

/** What the website shows today for one adult: package price + default hotels (twin sharing) + included activities, by season. */
export function PricePreview({ seasonalPrices, basePrice, itinerary, hotels, activities, startDate }: { seasonalPrices: Array<{ name: string; startDate?: string; endDate?: string; price: number; offerPrice?: number }>; basePrice: number; itinerary: ItineraryItem[]; hotels: InventoryAssetDTO[]; activities: ActivityDTO[]; startDate: string }) {
  const hotelById = new Map(hotels.map((hotel) => [hotel._id, hotel]));
  const activityById = new Map(activities.map((activity) => [activity._id, activity]));
  const ref = (value: unknown) => typeof value === "string" ? value : value && typeof value === "object" && "_id" in value ? String((value as { _id: unknown })._id) : "";
  // Same shape the server prices: hotel and activity references replaced by their records.
  const days = itinerary.map((day) => ({ ...day, hotels: (day.hotels ?? []).map((option) => ({ ...option, hotel_id: hotelById.get(ref(option.hotel_id)) ?? option.hotel_id })), activity: (day.activity ?? []).map((item) => ({ ...item, activity_id: activityById.get(ref(item.activity_id)) ?? item.activity_id })) })) as unknown as PackageStayDay[];
  const date = startDate || new Date().toISOString().slice(0, 10);
  const own = packageAdultPrice({ basePrice, seasonalPrices }, date);
  const total = packageFromPrice({ itinerary: days }, date, own);
  return (
    <div className="sm:col-span-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm">
      <p className="font-semibold">Website price on {new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${date}T12:00:00`))}: <span className="text-lg font-extrabold text-primary">{money(total)}</span> <span className="font-normal text-muted-foreground">per adult</span></p>
      <p className="mt-1 text-xs text-muted-foreground">{money(own)} package + {money(total - own)} default hotels (twin sharing) and included activities, at their season prices. Travellers pay the hotels per room, for the rooms and hotels they choose.</p>
    </div>
  );
}

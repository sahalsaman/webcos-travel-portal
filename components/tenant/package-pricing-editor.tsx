"use client";

import { useMemo, useState } from "react";
import { Search, Sparkles } from "lucide-react";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Select } from "@/components/select";
import { CurrencyCode } from "@/components/currency-code";
import { ALL_FREE, FREE_COUNT_OPTIONS, freeCountLabel } from "@/lib/child-pricing";
import type { ActivityDTO, ChildPolicyDTO, ItineraryItem } from "@/types";

export const DEFAULT_CHILD_POLICY: Required<ChildPolicyDTO> = { freeChildren: 0, freeInfants: 0, childWithBedPrice: null, childWithoutBedPrice: null, infantPrice: null, priceUnit: "amount" };

/** Cost per person included in the package: each day's default hotel + every activity. */
export function includedCosts(itinerary: ItineraryItem[]) {
  let hotelCost = 0, activityCost = 0;
  for (const day of itinerary) {
    const options = day.hotels ?? [];
    const chosen = options.find((option) => option.isDefault) ?? options[0];
    hotelCost += Math.max(0, Number(chosen?.cost) || 0);
    for (const activity of day.activity ?? []) activityCost += Math.max(0, Number(activity.price) || 0);
  }
  return { hotelCost, activityCost };
}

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

/** Adult price = agency's own costs & margin + included hotels + activities (per person). */
export function PriceBreakdownEditor({ auto, ownCost, hotelCost, activityCost, onAuto, onOwnCost }: { auto: boolean; ownCost: number; hotelCost: number; activityCost: number; onAuto: (auto: boolean) => void; onOwnCost: (value: number) => void }) {
  const total = ownCost + hotelCost + activityCost;
  return (
    <section className="sm:col-span-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
      <label className="flex items-start gap-3"><input type="checkbox" className="mt-1 size-4 accent-[var(--primary)]" checked={auto} onChange={(event) => onAuto(event.target.checked)} /><span><span className="font-semibold">Build the price from hotels &amp; activities</span><span className="block text-xs text-muted-foreground">The default hotel of each day and every activity in the itinerary are added to the Default season price automatically.</span></span></label>
      {auto ? (
        <div className="mt-4 grid items-end gap-3 sm:grid-cols-4">
          <div><Label className="mb-1.5 block">Your costs &amp; margin (<CurrencyCode />)</Label><Input type="number" min={0} value={ownCost} onChange={(event) => onOwnCost(Math.max(0, Number(event.target.value) || 0))} /><p className="mt-1 text-xs text-muted-foreground">Transport, guide, meals, markup…</p></div>
          <div className="rounded-lg border bg-background p-3"><p className="text-xs text-muted-foreground">Hotels (per person)</p><p className="font-semibold">{money(hotelCost)}</p></div>
          <div className="rounded-lg border bg-background p-3"><p className="text-xs text-muted-foreground">Activities (per person)</p><p className="font-semibold">{money(activityCost)}</p></div>
          <div className="rounded-lg border border-primary/30 bg-background p-3"><p className="text-xs text-muted-foreground">Adult price</p><p className="text-lg font-extrabold text-primary">{money(total)}</p></div>
        </div>
      ) : null}
    </section>
  );
}

/** Searchable list of the agency's activities for one country; picking one adds it to the day. */
export function ActivityPicker({ activities, country, onPick, onClose }: { activities: ActivityDTO[]; country: string; onPick: (activity: ActivityDTO) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const inCountry = useMemo(() => activities.filter((activity) => activity.status !== "inactive" && (!country || (activity.country || "India") === country)), [activities, country]);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (needle ? inCountry.filter((activity) => `${activity.title} ${activity.destination}`.toLowerCase().includes(needle)) : inCountry).slice(0, 30);
  }, [inCountry, query]);
  return (
    <div className="relative rounded-lg border bg-card p-3 shadow-sm">
      <div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input autoFocus role="combobox" aria-expanded="true" aria-controls="activity-picker-list" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Escape") onClose(); if (event.key === "Enter") { event.preventDefault(); if (matches[0]) onPick(matches[0]); } }} placeholder={`Search activities in ${country || "all countries"}`} className="pl-9" /></div>
      <ul id="activity-picker-list" role="listbox" className="mt-2 max-h-64 overflow-y-auto">
        {matches.map((activity) => (
          <li key={activity._id} role="option" aria-selected="false">
            <button type="button" onClick={() => onPick(activity)} className="flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted">
              <span className="min-w-0"><span className="block truncate font-medium">{activity.title}</span><span className="block truncate text-xs text-muted-foreground">{activity.destination}{activity.duration ? ` · ${activity.duration}` : ""}</span></span>
              <span className="shrink-0 font-semibold">{money(activity.basePrice)}<span className="text-xs font-normal text-muted-foreground"> / person</span></span>
            </button>
          </li>
        ))}
        {!matches.length ? <li className="px-3 py-4 text-center text-sm text-muted-foreground">{inCountry.length ? "No activity matches your search." : `No activities in ${country} yet. Add one under Inventory → Activities, or add a new one here.`}</li> : null}
      </ul>
      <div className="mt-2 flex justify-end"><button type="button" onClick={onClose} className="text-xs font-medium text-muted-foreground hover:text-foreground">Close</button></div>
    </div>
  );
}

export const ActivityIcon = Sparkles;

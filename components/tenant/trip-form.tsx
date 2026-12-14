"use client";

import { useState } from "react";
import { PackageAddonsEditor } from "@/components/tenant/package-addons-editor";
import { AirportSelect } from "@/components/tenant/airport-select";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Textarea } from "@/components/textarea";
import { Select } from "@/components/select";
import { Card, CardContent } from "@/components/card";
import { CLIMATE_OPTIONS, COUNTRY_OPTIONS, PACKAGE_EXCLUSION_OPTIONS, PACKAGE_INCLUSION_OPTIONS, PACKAGE_SERVICES, PACKAGE_SERVICE_LABELS, PACKAGE_TYPES, TRIP_CATEGORIES, TRIP_STATUSES, tripThemeLabel, type PackageService, type PackageType, type TripCategory } from "@/lib/constants";
import { resolveIncludedServices } from "@/components/package-service-icons";
import { itineraryDayHasContent, ItineraryEditor, normalizeItineraryDay, resizeItinerary } from "@/components/itinerary-editor";
import { SupplierDrawer } from "@/components/supplier-drawer";
import { CloudinaryImageUrlsField } from "@/components/cloudinary-image-urls-field";
import type { ActivityDTO, ChildPolicyDTO, DestinationDTO, InventoryAssetDTO, ItineraryItem, PackageAddon, SupplierDTO, TripDTO } from "@/types";
import { AddonActivitiesEditor, ChildPolicyEditor, DEFAULT_CHILD_POLICY, PricePreview } from "@/components/tenant/package-pricing-editor";

function toDateInput(d?: string) {
  return d ? new Date(d).toISOString().slice(0, 10) : "";
}

function dateToInput(date: Date) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return localDate.toISOString().slice(0, 10);
}

function todayInput() {
  return dateToInput(new Date());
}

function initialDurationDays(trip?: TripDTO) {
  if (!trip) return 3;
  if (trip.durationDays) return trip.durationDays;
  if (trip.itinerary.length) return trip.itinerary.length;
  return Math.max(1, Math.round((new Date(trip.endDate).getTime() - new Date(trip.startDate).getTime()) / 86_400_000) + 1);
}

function RequiredMark() {
  return <span className="text-destructive">*</span>;
}

function normalizeTripCategory(category?: string): TripCategory {
  const legacy: Record<string, TripCategory> = {
    Adventure: "Holiday Package",
    Group: "Group Trip",
    Luxury: "Holiday Package",
    "Wellness & spa": "Wellness",
  };

  if (category && (TRIP_CATEGORIES as readonly string[]).includes(category)) {
    return category as TripCategory;
  }
  return legacy[category ?? ""] ?? "Holiday Package";
}

function supplierId(value: TripDTO["supplier"]) {
  return typeof value === "string" ? value : value?._id ?? "";
}

export function TripForm({ trip: editingTrip, draft, destinations = [], suppliers = [], hotels = [], vehicles = [], activities = [] }: { trip?: TripDTO; draft?: TripDTO; destinations?: DestinationDTO[]; suppliers?: SupplierDTO[]; hotels?: InventoryAssetDTO[]; vehicles?: InventoryAssetDTO[]; activities?: ActivityDTO[] }) {
  // Initial values: the package being edited, else an AI draft (a new package until saved).
  const trip = editingTrip ?? draft;
  const router = useRouter();
  const editing = Boolean(editingTrip);
  const [loading, setLoading] = useState(false);
  const initialCountry = trip?.country
    ?? destinations.find((destination) => destination.title === trip?.destination)?.country
    ?? "India";

  const [form, setForm] = useState({
    title: trip?.title ?? "",
    destination: trip?.destination ?? destinations.find((destination) => destination.country === initialCountry)?.title ?? "",
    country: initialCountry,
    description: trip?.description ?? "",
    basePrice: trip?.basePrice ?? 0,
    seasonalPrices: trip?.seasonalPrices?.length ? trip.seasonalPrices : [{ name: "Default", climate: "" as const, startDate: "", endDate: "", price: trip?.basePrice ?? 0, offerPrice: 0, agentPrice: 0 }],
    totalSeats: trip?.totalSeats ?? 0,
    availableSeats: trip?.availableSeats ?? 0,
    startDate: toDateInput(trip?.startDate),
    endDate: toDateInput(trip?.endDate),
    pickupLocation: trip?.pickupLocation ?? "",
    pickupMapUrl: trip?.pickupMapUrl ?? "",
    pickupAirport: trip?.pickupAirport ?? "",
    category: normalizeTripCategory(trip?.category),
    packageType: trip?.packageType ?? "Standard" as PackageType,
    climate: trip?.climate ?? "",
    status: trip?.status ?? "draft",
    featured: trip?.featured ?? false,
    images: (trip?.images ?? []).join("\n"),
    inclusions: (trip?.inclusions ?? []).join("\n"),
    includedServices: resolveIncludedServices(trip?.includedServices, trip?.inclusions),
    exclusions: (trip?.exclusions ?? []).join("\n"),
    tags: (trip?.tags ?? []).join(", "),
    holidayPackage: trip?.holidayPackage ?? true,
    supplierPackage: trip?.supplierPackage ?? false,
    supplier: supplierId(trip?.supplier),
    visaRequired: trip?.visaRequired ?? false,
    visaNote: trip?.visaNote ?? "",
    visaDocuments: (trip?.visaDocuments ?? []).join("\n"),
    visaFee: trip?.visaFee ?? 0,
    permitRequired: trip?.permitRequired ?? false,
    permitNote: trip?.permitNote ?? "",
    permitDocuments: (trip?.permitDocuments ?? []).join("\n"),
    permitFee: trip?.permitFee ?? 0,
  });
  const [addons, setAddons] = useState<PackageAddon[]>(trip?.addons ?? []);
  const savedDurationDays = initialDurationDays(trip);
  // Duration: number of days and nights. The itinerary always has one section per day.
  const [durationDays, setDurationDays] = useState(savedDurationDays);
  const [durationNights, setDurationNights] = useState(trip?.durationNights ?? Math.max(0, savedDurationDays - 1));
  const [itinerary, setItinerary] = useState<ItineraryItem[]>(() => resizeItinerary((trip?.itinerary ?? []).map(normalizeItineraryDay), savedDurationDays));
  const changeDays = (days: number) => {
    const next = Math.max(1, Math.min(60, Math.floor(days) || 1));
    const dropped = itinerary.slice(next).filter(itineraryDayHasContent).length;
    if (dropped && !window.confirm(`Reducing to ${next} days removes the details of ${dropped} later day${dropped === 1 ? "" : "s"}. Continue?`)) return;
    setDurationDays(next);
    setDurationNights((nights) => Math.min(next, nights === durationDays - 1 ? next - 1 : nights));
    setItinerary((items) => resizeItinerary(items, next));
  };
  const [childPolicy, setChildPolicy] = useState<ChildPolicyDTO>({ ...DEFAULT_CHILD_POLICY, ...trip?.childPolicy });
  const [addonActivities, setAddonActivities] = useState<Array<{ activity_id: string; day: number }>>(() => (trip?.addonActivities ?? []).map((item) => ({ activity_id: typeof item.activity_id === "string" ? item.activity_id : item.activity_id._id, day: item.day ?? 1 })));
  const changeItinerary = (items: ItineraryItem[]) => setItinerary(items);
  const [pickingAddonActivity, setPickingAddonActivity] = useState(false);
  // `holidayPackage` is a legacy field where true means a flexible/custom-date
  // package. Keep the persisted shape compatible while presenting the clearer
  // fixed-departure choice in the form.
  const fixedDeparture = !form.holidayPackage;
  const showDateAndSeats = fixedDeparture;
  const countryDestinations = destinations.filter((destination) => destination.country === form.country);

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function onDestinationChange(value: string) {
    const destination = destinations.find((item) => item.title === value);
    setForm((current) => ({
      ...current,
      destination: value,
      country: destination?.country ?? current.country,
    }));
  }

  function onCountryChange(country: string) {
    const destinationsForCountry = destinations.filter((destination) => destination.country === country);
    setForm((current) => ({
      ...current,
      country,
      destination: destinationsForCountry.some((destination) => destination.title === current.destination)
        ? current.destination
        : destinationsForCountry[0]?.title ?? "",
    }));
  }

  function toggleIncludedService(service: PackageService) {
    setForm((current) => ({
      ...current,
      includedServices: current.includedServices.includes(service)
        ? current.includedServices.filter((item) => item !== service)
        : [...current.includedServices, service],
    }));
  }

  function togglePackageItem(kind: "inclusions" | "exclusions", item: string) {
    setForm((current) => {
      const values = lines(current[kind]);
      const next = values.includes(item) ? values.filter((value) => value !== item) : [...values, item];
      return { ...current, [kind]: next.join("\n") };
    });
  }

  const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (durationDays < 1 || durationNights < 0 || durationNights > durationDays) {
      toast.error("Enter the number of days (1 or more) and nights (up to the number of days).");
      return;
    }
    if (form.supplierPackage && !form.supplier) {
      toast.error("Select a supplier for this supplier package.");
      return;
    }
    setLoading(true);
    const startDate = showDateAndSeats ? form.startDate : form.startDate || todayInput();
    const endDate = showDateAndSeats ? form.endDate : form.endDate || startDate;
    const totalSeats = showDateAndSeats ? Number(form.totalSeats) : 999;
    const availableSeats = showDateAndSeats ? Number(form.availableSeats) || totalSeats : 999;
    if (showDateAndSeats && availableSeats > totalSeats) {
      toast.error("Available seats cannot exceed total seats.");
      return;
    }
    if (showDateAndSeats && new Date(endDate) < new Date(startDate)) {
      toast.error("End date must be on or after the start date.");
      return;
    }
    const payload = {
      title: form.title,
      destination: form.destination,
      country: form.country,
      description: form.description,
      basePrice: Number(form.seasonalPrices.find((season) => season.name === "Default")?.offerPrice || form.seasonalPrices.find((season) => season.name === "Default")?.price || form.basePrice),
      seasonalPrices: form.seasonalPrices,
      childPolicy,
      addonActivities,
      durationDays,
      durationNights,
      totalSeats,
      availableSeats,
      startDate,
      endDate,
      pickupLocation: form.pickupLocation,
      pickupMapUrl: form.pickupMapUrl.trim(),
      pickupAirport: form.pickupAirport,
      category: form.category,
      packageType: form.packageType,
      climate: form.climate,
      status: form.status,
      featured: form.featured,
      images: lines(form.images),
      inclusions: lines(form.inclusions),
      includedServices: form.includedServices,
      exclusions: lines(form.exclusions),
      holidayPackage: form.holidayPackage,
      supplierPackage: form.supplierPackage,
      supplier: form.supplier,
      visaRequired: form.visaRequired,
      visaNote: form.visaNote,
      visaDocuments: lines(form.visaDocuments),
      visaFee: Number(form.visaFee),
      permitRequired: form.permitRequired,
      permitNote: form.permitNote,
      permitDocuments: lines(form.permitDocuments),
      permitFee: Number(form.permitFee),
      tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
      addons: addons.filter((addon) => addon.name.trim()).map((addon) => ({ ...addon, name: addon.name.trim(), price: Number(addon.price) || 0 })),
      // Every day is kept (one per day of the duration); a day without a title is saved as "Day n".
      itinerary: resizeItinerary(itinerary, durationDays).map((day, idx) => ({ ...day, day: idx + 1, title: day.title.trim() || `Day ${idx + 1}` })),
    };

    try {
      const res = await fetch(
        editing ? `/api/packages/${editingTrip!._id}` : "/api/packages",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message || "Save failed");
      toast.success(editing ? "Package updated" : "Package created");
      router.push("/inventory/packages");
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <Card>
        <CardContent className="grid gap-4 p-6 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <Label className="mb-1.5 block">Package name <RequiredMark /></Label>
            <Input value={form.title} onChange={(e) => set("title", e.target.value)} required />
          </div>
             <div>
              <Label className="mb-1.5 block">Duration <RequiredMark /></Label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block"><span className="mb-1 block text-xs text-muted-foreground">Number of days</span><Input type="number" min={1} max={60} value={durationDays} onChange={(e) => changeDays(Number(e.target.value))} required aria-label="Number of days" /></label>
                <label className="block"><span className="mb-1 block text-xs text-muted-foreground">Number of nights</span><Input type="number" min={0} max={durationDays} value={durationNights} onChange={(e) => setDurationNights(Math.max(0, Math.min(durationDays, Math.floor(Number(e.target.value)) || 0)))} required aria-label="Number of nights" /></label>
              </div>
            </div>
          <div>
            <Label className="mb-1.5 block">Country <RequiredMark /></Label>
            <Select value={form.country} onChange={(e) => onCountryChange(e.target.value)} required>
              {COUNTRY_OPTIONS.map((country) => <option key={country.code} value={country.name}>{country.name}</option>)}
            </Select>
          </div>
          <div>
            <Label className="mb-1.5 block">Destination <RequiredMark /></Label>
            <Select value={form.destination} onChange={(e) => onDestinationChange(e.target.value)} required>
              {form.destination && !countryDestinations.some((destination) => destination.title === form.destination) ? (
                <option value={form.destination}>{form.destination} (Saved)</option>
              ) : null}
              {!countryDestinations.length ? <option value="">No destinations available</option> : null}
              {countryDestinations.map((destination) => (
                <option key={destination._id} value={destination.title}>
                  {destination.title}{destination.status === "inactive" ? " (Inactive)" : ""}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label className="mb-1.5 block">Status</Label>
            <Select value={form.status} onChange={(e) => set("status", e.target.value as typeof form.status)}>
              {TRIP_STATUSES.map((s) => <option key={s} value={s}>{s === "soldout" ? "Sold out" : s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
            </Select>
          </div>
            <SeasonPriceEditor seasons={form.seasonalPrices} onChange={(seasonalPrices) => set("seasonalPrices", seasonalPrices)} />
            <ChildPolicyEditor value={childPolicy} onChange={setChildPolicy} />
          <div>
            <Label className="mb-1.5 block">Pickup location</Label>
            <Input value={form.pickupLocation} onChange={(e) => set("pickupLocation", e.target.value)} placeholder="e.g. Kochi" />
          </div>
          <div>
            <Label className="mb-1.5 block">Pickup location (Google Maps link)</Label>
            <Input type="url" value={form.pickupMapUrl} onChange={(e) => set("pickupMapUrl", e.target.value)} placeholder="https://maps.app.goo.gl/…" />
          </div>
          <div>
            <Label className="mb-1.5 block">Pickup airport</Label>
            <AirportSelect value={form.pickupAirport} onChange={(code) => set("pickupAirport", code)} />
            <p className="mt-1 text-xs text-muted-foreground">Travellers who add flights fly into this airport.</p>
          </div>
          <div>
            <Label className="mb-1.5 block">Theme</Label>
            <Select value={form.category} onChange={(e) => set("category", e.target.value as typeof form.category)}>
              {TRIP_CATEGORIES.map((c) => <option key={c} value={c}>{tripThemeLabel(c)}</option>)}
            </Select>
          </div>
          <div>
            <Label className="mb-1.5 block">Category</Label>
            <Select value={form.packageType} onChange={(e) => set("packageType", e.target.value as PackageType)}>
              {PACKAGE_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </Select>
          </div>
          <div className="sm:col-span-2">
            <Label className="mb-1.5 block">Tags (comma separated)</Label>
            <Input value={form.tags} onChange={(e) => set("tags", e.target.value)} placeholder="beach, luxury" />
          </div>
          <div className="flex items-center sm:pt-5">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={form.featured}
                onChange={(e) => set("featured", e.target.checked)}
                className="size-4 accent-[var(--primary)]"
              />
              Featured package
            </label>
          </div>
          <div className="sm:col-span-2">
            <Label className="mb-1.5 block">Description</Label>
            <Textarea
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              className="min-h-28"
            />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-6 p-6 lg:grid-cols-2">
          <RequirementFields kind="Visa" country={form.country} enabled={form.visaRequired} note={form.visaNote} documents={form.visaDocuments} fee={form.visaFee} onEnabled={(value)=>set("visaRequired",value)} onNote={(value)=>set("visaNote",value)} onDocuments={(value)=>set("visaDocuments",value)} onFee={(value)=>set("visaFee",value)}/>
          <RequirementFields kind="Permit" country={form.country} enabled={form.permitRequired} note={form.permitNote} documents={form.permitDocuments} fee={form.permitFee} onEnabled={(value)=>set("permitRequired",value)} onNote={(value)=>set("permitNote",value)} onDocuments={(value)=>set("permitDocuments",value)} onFee={(value)=>set("permitFee",value)}/>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-4 p-6 sm:grid-cols-3">
 
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 sm:pt-5 sm:col-span-3">
            <label className="flex items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={fixedDeparture}
                onChange={(e) => set("holidayPackage", !e.target.checked)}
                className="size-4 accent-[var(--primary)]"
              />
              Fixed Departures
            </label>
            <label className="flex items-center gap-2 text-sm font-medium">
              <input type="checkbox" checked={form.supplierPackage} onChange={(e) => set("supplierPackage", e.target.checked)} className="size-4 accent-[var(--primary)]" />
              Supplier package
            </label>
          </div>
          <div className="sm:col-span-3 flex flex-wrap items-end gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4"><div className="min-w-60 flex-1"><Label className="mb-1.5 block">Supplier {form.supplierPackage ? <RequiredMark /> : <span className="text-muted-foreground">(optional)</span>}</Label><Select required={form.supplierPackage} value={form.supplier} onChange={(event) => set("supplier", event.target.value)}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.companyName} · {supplier.phone}</option>)}</Select></div><SupplierDrawer supplierOptions={suppliers} /></div>
          {showDateAndSeats ? (
            <>
              <div>
                <Label className="mb-1.5 block">Total seats <RequiredMark /></Label>
                <Input type="number" min={1} value={form.totalSeats} onChange={(e) => set("totalSeats", Number(e.target.value))} required />
              </div>
              <div>
                <Label className="mb-1.5 block">Available seats <RequiredMark /></Label>
                <Input type="number" min={0} value={form.availableSeats} onChange={(e) => set("availableSeats", Number(e.target.value))} required />
              </div>
              <div>
                <Label className="mb-1.5 block">Start date <RequiredMark /></Label>
                <Input type="date" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} required />
              </div>
              <div>
                <Label className="mb-1.5 block">End date <RequiredMark /></Label>
                <Input type="date" min={form.startDate || undefined} value={form.endDate} onChange={(e) => set("endDate", e.target.value)} required />
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-dashed border-primary/40 bg-primary/5 p-4 text-sm text-muted-foreground sm:col-span-2">
              <p className="font-medium text-foreground">Flexible departure</p>
              <p className="mt-1">Leave Fixed Departures unchecked when customers can choose their travel date. Dates and seats will be handled per enquiry.</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
          <CloudinaryImageUrlsField className="sm:col-span-2" value={form.images} onChange={(value) => set("images", value)} />
          <div className="sm:col-span-2">
            <Label className="mb-1.5 block">Highlights</Label>
            <p className="mb-3 text-xs text-muted-foreground">Select the Highlights in this package. They will appear with icons on the website.</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
              {PACKAGE_SERVICES.map((service) => (
                <label key={service} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg border border-border px-3 py-2 text-sm font-medium transition-colors hover:bg-secondary/50 has-checked:border-primary/40 has-checked:bg-primary/5">
                  <input
                    type="checkbox"
                    checked={form.includedServices.includes(service)}
                    onChange={() => toggleIncludedService(service)}
                    className="size-4 accent-[var(--primary)]"
                  />
                  {PACKAGE_SERVICE_LABELS[service]}
                </label>
              ))}
            </div>
          </div>
          <div className="sm:col-span-2 grid gap-6 lg:grid-cols-2">
            <PackageChecklist title="Package inclusions" options={PACKAGE_INCLUSION_OPTIONS} selected={lines(form.inclusions)} onToggle={(item) => togglePackageItem("inclusions", item)} />
            <PackageChecklist title="Package exclusions" options={PACKAGE_EXCLUSION_OPTIONS} selected={lines(form.exclusions)} onToggle={(item) => togglePackageItem("exclusions", item)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-6"><ItineraryEditor value={itinerary} onChange={changeItinerary} hotels={hotels} vehicles={vehicles} activities={activities} country={form.country} nights={durationNights} /></CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-6 p-6"><PackageAddonsEditor value={addons} onChange={setAddons} extraAction={<Button type="button" variant="outline" onClick={() => setPickingAddonActivity(true)}><Plus className="size-4" />Select add-on activities</Button>} /><AddonActivitiesEditor value={addonActivities} onChange={setAddonActivities} activities={activities} country={form.country} days={Math.max(1, itinerary.length)} picking={pickingAddonActivity} onPickingChange={setPickingAddonActivity} /></CardContent>
      </Card>

            <PricePreview seasonalPrices={form.seasonalPrices} basePrice={form.basePrice} itinerary={itinerary} hotels={hotels} activities={activities} startDate={fixedDeparture ? form.startDate : ""} />
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.back()}>
          Cancel
        </Button>
        <Button type="submit" variant="gradient" disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : null}
          {editing ? "Save changes" : "Create package"}
        </Button>
      </div>
    </form>
  );
}

function PackageChecklist({ title, options, selected, onToggle }: { title: string; options: readonly string[]; selected: string[]; onToggle: (item: string) => void }) {
  return <div><Label className="mb-1.5 block">{title}</Label><p className="mb-3 text-xs text-muted-foreground">Tick the items that should appear on the public package page.</p><div className="max-h-80 space-y-2 overflow-y-auto rounded-xl border border-border p-3">{options.map((item) => <label key={item} className="flex cursor-pointer items-start gap-2 rounded-lg p-2 text-sm transition-colors hover:bg-secondary/50 has-checked:bg-primary/5"><input type="checkbox" checked={selected.includes(item)} onChange={() => onToggle(item)} className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]" /> <span>{item}</span></label>)}</div></div>;
}

type Season = { name: string; climate?: (typeof CLIMATE_OPTIONS)[number] | ""; startDate?: string; endDate?: string; price: number; offerPrice?: number; agentPrice?: number };
function SeasonPriceEditor({ seasons, onChange }: { seasons: Season[]; onChange: (value: Season[]) => void }) {
  const update = (index: number, key: keyof Season, value: string | number) => onChange(seasons.map((season, i) => i === index ? { ...season, [key]: value } : season));
  return <section className="sm:col-span-3 overflow-x-auto rounded-xl border bg-secondary/30 p-4"><div className="mb-4 flex items-center justify-between gap-3"><div><Label className="text-base">Seasonal prices</Label><p className="mt-1 text-xs text-muted-foreground">Default is used when no dated season is active. Dated seasons repeat every year.</p></div><Button type="button" size="sm" variant="outline" onClick={() => onChange([...seasons, { name: `Season ${seasons.length}`, climate: "" as const, startDate: "", endDate: "", price: 0, offerPrice: 0, agentPrice: 0 }])}><Plus className="size-4"/>Add season</Button></div><div className="min-w-[980px]"><div className="grid grid-cols-[1fr_150px_280px_repeat(3,minmax(0,1fr))_36px] gap-3 border-b px-1 pb-2 text-xs font-semibold text-muted-foreground"><span>Season</span><span>Climate</span><span>Season date range</span><span>Price</span><span>Offer price</span><span>Agent price</span><span/></div>{seasons.map((season, index) => <div key={`${season.name}-${index}`} className="grid grid-cols-[1fr_150px_280px_repeat(3,minmax(0,1fr))_36px] gap-3 border-b py-3 last:border-0"><Input value={season.name} disabled={index === 0} onChange={(e) => update(index, "name", e.target.value)} placeholder="Season name"/><Select value={season.climate ?? ""} onChange={(e) => update(index, "climate", e.target.value)}><option value="">Select</option>{CLIMATE_OPTIONS.map((item) => <option key={item} value={item}>{item}</option>)}</Select><div className="flex items-center gap-2 rounded-md border bg-background px-2"><Input type="date" disabled={index === 0} value={season.startDate ?? ""} onChange={(e) => update(index, "startDate", e.target.value)} className="border-0 px-1 shadow-none"/><span className="text-muted-foreground">—</span><Input type="date" disabled={index === 0} min={season.startDate || undefined} value={season.endDate ?? ""} onChange={(e) => update(index, "endDate", e.target.value)} className="border-0 px-1 shadow-none"/></div><Input type="number" min={0} value={season.price} onChange={(e) => update(index, "price", Number(e.target.value))}/><Input type="number" min={0} value={season.offerPrice ?? 0} onChange={(e) => update(index, "offerPrice", Number(e.target.value))}/><Input type="number" min={0} value={season.agentPrice ?? 0} onChange={(e) => update(index, "agentPrice", Number(e.target.value))}/>{index === 0 ? <span className="text-xs text-muted-foreground">Default</span> : <Button type="button" size="icon" variant="ghost" className="text-destructive" onClick={() => onChange(seasons.filter((_, i) => i !== index))}><Trash2 className="size-4"/></Button>}</div>)}</div></section>;
}

function RequirementFields({kind,country,enabled,note,documents,fee,onEnabled,onNote,onDocuments,onFee}:{kind:"Visa"|"Permit";country:string;enabled:boolean;note:string;documents:string;fee:number;onEnabled:(value:boolean)=>void;onNote:(value:string)=>void;onDocuments:(value:string)=>void;onFee:(value:number)=>void}){return <section className="space-y-4 rounded-xl border p-4"><label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={enabled} onChange={(event)=>onEnabled(event.target.checked)} className="size-4 accent-[var(--primary)]"/>{kind} mandatory for {country}</label>{enabled&&<><div><Label className="mb-1.5 block">{kind} fee per traveler (₹)</Label><Input type="number" min={0} step={1} value={fee} onChange={(event)=>onFee(Number(event.target.value))}/><p className="mt-1 text-xs text-muted-foreground">Applied when the traveler selects No.</p></div><div><Label className="mb-1.5 block">Note shown to travelers</Label><Textarea value={note} onChange={(event)=>onNote(event.target.value)} placeholder={`Explain the ${kind.toLowerCase()} requirement and next steps.`} required className="min-h-20"/></div><div><Label className="mb-1.5 block">Required documents (one per line)</Label><Textarea value={documents} onChange={(event)=>onDocuments(event.target.value)} placeholder={kind==="Visa"?"Passport copy\nPassport-size photo\nBank statement":"Passport copy\nExisting visa copy\nApplication form"} required className="min-h-28"/><p className="mt-1 text-xs text-muted-foreground">Travelers who answer No must upload every listed document.</p></div></>}</section>}

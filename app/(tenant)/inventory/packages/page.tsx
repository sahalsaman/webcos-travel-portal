import Link from "next/link";
import { FileUp, Plus, Route, Search } from "lucide-react";
import { Badge } from "@/components/badge";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Select } from "@/components/select";
import { PackageStatusSelect } from "@/components/package-status-select";
import { DataTable } from "@/components/data-table";
import { listTenantTrips } from "@/lib/dashboard";
import { cn, formatDate, formatINR } from "@/lib/utils";
import type { TripDTO } from "@/types";
import { tripThemeLabel } from "@/lib/constants";
import { PackageRowActions } from "@/components/package-row-actions";

type ScheduleFilter = "all" | "scheduled" | "non-scheduled" | "supplier";

export default async function PackageInventoryPage({ searchParams }: { searchParams: Promise<{ schedule?: string; c?: string; q?: string; destination?: string; status?: string }> }) {
  const params = await searchParams;
  const schedule: ScheduleFilter = params.schedule === "scheduled" || params.schedule === "non-scheduled" || params.schedule === "supplier" ? params.schedule : "all";
  const query = params.q?.trim() ?? "";
  const destination = params.destination?.trim() ?? "";
  const status = params.status?.trim() ?? "";
  const allTrips = await listTenantTrips() as TripDTO[];
  const scheduledCount = allTrips.filter((trip) => !(trip.holidayPackage ?? false)).length;
  const nonScheduledCount = allTrips.length - scheduledCount;
  const supplierCount = allTrips.filter((trip) => trip.supplierPackage).length;
  const scheduleTrips = schedule === "all"
    ? allTrips
    : allTrips.filter((trip) => schedule === "scheduled" ? !(trip.holidayPackage ?? false) : schedule === "supplier" ? Boolean(trip.supplierPackage) : (trip.holidayPackage ?? false));
  const trips = scheduleTrips.filter((trip) => {
    const matchesQuery = !query || [trip.title, trip.destination, trip.country, trip.category].some((value) => value.toLowerCase().includes(query.toLowerCase()));
    return matchesQuery && (!destination || trip.destination === destination) && (!status || trip.status === status);
  });
  const destinations = [...new Set(allTrips.map((trip) => trip.destination).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const statuses = [...new Set(allTrips.map((trip) => trip.status).filter(Boolean))].sort();
  const filters = [{ value: "all", label: "All", count: allTrips.length }, { value: "non-scheduled", label: "Tour Packages", count: nonScheduledCount }, { value: "scheduled", label: "Fixed Departures", count: scheduledCount }, { value: "supplier", label: "Supplier packages", count: supplierCount }] as const;


    return <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Packages</h2><p className="text-sm text-muted-foreground">Travel plans.</p></div><div className="flex flex-wrap items-center gap-3"><div className="inline-flex rounded-lg border border-border bg-muted/50 p-1" aria-label="Package schedule filter">{filters.map((item) => <Link key={item.value} href={{ pathname: "/inventory/packages", query: { ...(params.c ? { c: params.c } : {}), ...(query ? { q: query } : {}), ...(destination ? { destination } : {}), ...(status ? { status } : {}), ...(item.value !== "all" ? { schedule: item.value } : {}) } }} aria-current={schedule === item.value ? "page" : undefined} className={cn("inline-flex h-9 items-center gap-2 rounded-md px-3 text-sm font-medium transition-colors", schedule === item.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>{item.label}<span className="rounded-full bg-secondary px-1.5 py-0.5 text-[11px]">{item.count}</span></Link>)}</div><Button asChild variant="gradient"><Link href="/inventory/packages/ai"><FileUp className="size-4" />AI Generate package</Link></Button><Button asChild variant="gradient"><Link href="/inventory/packages/new"><Plus className="size-4" />Add Package</Link></Button></div></div>
      <form className="grid gap-3 rounded-xl border border-border bg-card p-4 md:grid-cols-[minmax(0,1fr)_220px_180px_auto_auto]" action="/inventory/packages"><input type="hidden" name="schedule" value={schedule === "all" ? "" : schedule} /><input type="hidden" name="c" value={params.c ?? ""} /><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input name="q" defaultValue={query} className="pl-9" placeholder="Search package, destination, country…" /></div><Select name="destination" defaultValue={destination}><option value="">All destinations</option>{destinations.map((item) => <option key={item} value={item}>{item}</option>)}</Select><Select name="status" defaultValue={status}><option value="">All statuses</option>{statuses.map((item) => <option key={item} value={item}>{item.charAt(0).toUpperCase() + item.slice(1)}</option>)}</Select><Button type="submit" variant="outline">Apply filters</Button><Button asChild type="button" variant="ghost"><Link href={{ pathname: "/inventory/packages", query: params.c ? { c: params.c } : {} }}>Clear</Link></Button></form>
      <DataTable label="packages" minWidth="min-w-[1020px]" columns={[{ key: "package", header: "Packages" }, { key: "destination", header: "Destination / Category" }, { key: "schedule", header: "Schedule" }, { key: "price", header: "Price/Seats" }, { key: "status", header: "Status" }, { key: "action", header: "Action", className: "text-right", actionMenu: false }]} rows={trips.map((trip) => { const customDate = trip.holidayPackage ?? false; return { id: trip._id, className: "align-top", cells: [<div key="package" className="flex w-72 gap-3"><div className="h-12 w-18 shrink-0 rounded-md bg-cover bg-center" style={{ backgroundImage: `url(${JSON.stringify(trip.images?.[0] || "/default_image.png").slice(1, -1)})` }} /><div className="min-w-0"><p className="truncate font-semibold">{trip.title}</p>{trip.featured ? <Badge variant="warning" className="mt-1">Featured</Badge> : null}<Badge variant="secondary" className="mt-1">{tripThemeLabel(trip.category)}</Badge></div></div>, <div key="destination"><p className="font-medium">{trip.destination}</p><span className="text-xs text-muted-foreground">{trip.packageType ?? "Standard"}</span></div>, <div key="schedule" className="text-xs"><p className="font-semibold">{(() => { const span = !customDate && trip.startDate && trip.endDate ? Math.round((new Date(trip.endDate).getTime() - new Date(trip.startDate).getTime()) / 86_400_000) + 1 : 0; const days = span > 0 ? span : Number(trip.durationDays) || trip.itinerary?.length || 0; return `${days} ${days === 1 ? "day" : "days"}`; })()}</p>{customDate ? <p className="font-medium">Customer selected</p> : <><p>{formatDate(trip.startDate)}</p><p className="text-muted-foreground">to {formatDate(trip.endDate)}</p></>}</div>, <div key="price"><p className="font-semibold text-primary">{formatINR(trip.basePrice)}</p>{customDate ? <span className="text-xs text-muted-foreground">On request</span> : <p className="font-semibold">{trip.availableSeats}/{trip.totalSeats}</p>}</div>, <PackageStatusSelect key="status" id={trip._id} status={trip.status} />, <div key="action" data-row-actions="" className="text-right"><PackageRowActions id={trip._id} title={trip.title} /></div>] }; })} empty={<EmptyState icon={Route} title="No itineraries" action={<Button asChild variant="gradient"><Link href="/inventory/packages/new"><Plus className="size-4" />Add Package</Link></Button>} />} />
    </div>;
  }

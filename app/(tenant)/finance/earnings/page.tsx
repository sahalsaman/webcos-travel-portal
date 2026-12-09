import Link from "next/link";
import { Landmark } from "lucide-react";
import { DataTable } from "@/components/data-table";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { INCOME_CATEGORIES, listAgencyIncome, type IncomeCategory } from "@/lib/agency-income";
import { cn, formatDate, formatINR } from "@/lib/utils";

const LABELS: Record<"all" | IncomeCategory, string> = {
  all: "All", holiday: "Holiday", flight: "Flight", hotel: "Hotel", transportation: "Transportation", activity: "Activities", other: "Other",
};
const FILTERS = ["all", ...INCOME_CATEGORIES] as const;
type Filter = (typeof FILTERS)[number];

export default async function TenantEarningsPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  const { type } = await searchParams;
  const filter: Filter = FILTERS.includes(type as Filter) ? type as Filter : "all";
  const all = await listAgencyIncome().catch(() => []);
  const rows = filter === "all" ? all : all.filter((row) => row.category === filter);
  const count = (key: Filter) => (key === "all" ? all.length : all.filter((row) => row.category === key).length);
  const received = rows.reduce((sum, row) => sum + row.amount, 0);
  const income = rows.reduce((sum, row) => sum + row.income, 0);

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-bold">Agency Earnings</h2>
        <p className="text-sm text-muted-foreground">Income from paid holidays, flights, hotels, transportation, activities and other paid items.</p>
      </div>

      <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Earning type">
        {FILTERS.map((key) => (
          <Link key={key} href={key === "all" ? "/finance/earnings" : `/finance/earnings?type=${key}`} aria-current={filter === key ? "page" : undefined}
            className={cn("flex shrink-0 items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors", filter === key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-secondary/50")}>
            {LABELS[key]}<span className={cn("rounded-full px-1.5 text-xs", filter === key ? "bg-white/20" : "bg-secondary")}>{count(key)}</span>
          </Link>
        ))}
      </nav>

      <div className="flex flex-wrap gap-x-8 gap-y-2 rounded-lg border border-border bg-secondary/30 px-4 py-3 text-sm">
        <p><span className="text-muted-foreground">Paid {filter === "all" ? "items" : LABELS[filter].toLowerCase()}:</span> <span className="font-bold">{rows.length}</span></p>
        <p><span className="text-muted-foreground">Customer payments:</span> <span className="font-bold">{formatINR(received)}</span></p>
        <p><span className="text-muted-foreground">Agency earnings:</span> <span className="font-bold text-primary">{formatINR(income)}</span></p>
      </div>

      {rows.length ? (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <DataTable
              columns={[{ key: "type", header: "Type" }, { key: "booking", header: "Reference" }, { key: "itinerary", header: "Details" }, { key: "customer", header: "Customer" }, { key: "source", header: "Source" }, { key: "booking-amount", header: "Customer paid" }, { key: "agency-earning", header: "Agency earning" }, { key: "date", header: "Date" }]}
              rows={rows.map((row) => ({
                id: row.id,
                cells: [
                  <div key="type" className="p-4"><span className="rounded-full bg-secondary px-2.5 py-0.5 text-xs font-semibold">{LABELS[row.category]}</span></div>,
                  <div key="ref" className="p-4 font-mono text-xs">{row.reference || "—"}</div>,
                  <div key="details" className="p-4"><p className="font-medium">{row.title}</p>{row.subtitle ? <p className="text-xs text-muted-foreground">{row.subtitle}</p> : null}</div>,
                  <div key="customer" className="p-4">{row.customer || "—"}</div>,
                  <div key="source" className="p-4">{row.source}</div>,
                  <div key="amount" className="p-4">{formatINR(row.amount)}</div>,
                  <div key="income" className="p-4 font-bold text-primary">{formatINR(row.income)}</div>,
                  <div key="date" className="p-4 text-muted-foreground">{row.date ? formatDate(row.date) : "—"}</div>,
                ],
              }))}
            />
          </CardContent>
        </Card>
      ) : (
        <EmptyState icon={Landmark} title={filter === "all" ? "No agency earnings yet" : `No ${LABELS[filter].toLowerCase()} earnings yet`} description="Paid bookings will appear here." />
      )}
    </div>
  );
}

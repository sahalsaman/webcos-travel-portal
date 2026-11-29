import { DataTable } from "@/components/data-table";
import { IndianRupee, CalendarCheck, Plane, Users } from "lucide-react";
import { StatCard } from "@/components/stat-card";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/card";
import { CsvExportButton, PrintButton } from "@/components/report-export";
import {
  getTenantStats,
  listTenantBookings,
  listTenantTrips,
  listTenantPartners,
} from "@/lib/dashboard";
import { formatINR, formatDate } from "@/lib/utils";

/* eslint-disable @typescript-eslint/no-explicit-any */
export default async function ReportsPage() {
  const [stats, bookings, trips, partners] = await Promise.all([
    getTenantStats(),
    listTenantBookings(),
    listTenantTrips(),
    listTenantPartners(),
  ]);

  const bookingRows = (bookings as any[]).map((b) => ({
    Booking: b.bookingNumber,
    Package: b.trip?.title ?? "",
    Traveler: b.traveler?.name ?? "",
    Source: b.partner?.businessName ?? "Direct",
    Seats: b.seats,
    Amount: b.totalAmount,
    PartnerEarnings: b.partnerEarnings,
    Payment: b.paymentStatus,
    Status: b.status,
    Date: formatDate(b.createdAt),
  }));

  const tripRows = (trips as any[]).map((t) => ({
    Title: t.title,
    Destination: t.destination,
    Theme: t.category,
    BasePrice: t.basePrice,
    Seats: `${t.availableSeats}/${t.totalSeats}`,
    Status: t.status,
  }));

  const partnerRows = (partners as any[]).map((p) => ({
    Business: p.businessName,
    Type: p.partnerType,
    Email: p.user?.email ?? "",
    Status: p.status,
    TotalEarnings: p.totalEarnings,
    PendingEarnings: p.pendingEarnings,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Reports</h1>
          <p className="text-muted-foreground">Export revenue, bookings, packages & partners</p>
        </div>
        <PrintButton />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Gross Revenue" value={formatINR(stats.revenue)} icon={IndianRupee} accent="success" />
        <StatCard label="Bookings" value={stats.bookings} icon={CalendarCheck} accent="accent" />
        <StatCard label="Packages" value={stats.trips} icon={Plane} />
        <StatCard label="Partners" value={stats.partners} icon={Users} accent="warning" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Export data (CSV / Excel)</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <CsvExportButton rows={bookingRows} filename="bookings.csv" label="Revenue & Bookings" />
          <CsvExportButton rows={tripRows} filename="packages.csv" label="Packages" />
          <CsvExportButton rows={partnerRows} filename="partners.csv" label="Partners" />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Booking report ({bookingRows.length})</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <DataTable columns={[{key:"booking",header:"Booking"},{key:"package",header:"Package"},{key:"source",header:"Source"},{key:"amount",header:"Amount"},{key:"status",header:"Status"},{key:"date",header:"Date"}]} rows={[...([bookingRows.slice(0, 25).map((r, i) => (
                ({id:String(i),cells:[<div className="p-2 font-mono text-xs">{r.Booking}</div>,<div className="p-2">{r.Package}</div>,<div className="p-2 text-muted-foreground">{r.Source}</div>,<div className="p-2">{formatINR(Number(r.Amount))}</div>,<div className="p-2 capitalize">{r.Status}</div>,<div className="p-2 text-muted-foreground">{r.Date}</div>]})
              ))].flat().filter(Boolean))]} />
        </CardContent>
      </Card>
    </div>
  );
}

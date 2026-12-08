import { DataTable } from "@/components/data-table";
import Link from "next/link";
import {
  Plane,
  MapPin,
  CalendarCheck,
  IndianRupee,
  Users,
  UserCircle,
  Star,
  MessageSquareWarning,
} from "lucide-react";
import { StatCard } from "@/components/stat-card";
import { AreaTrendChart, BarRankChart } from "@/components/charts";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/button";
import { getTenantStats, getTenantCharts, getRecentBookings, getTenantReputationSummary } from "@/lib/dashboard";
import { formatINR, formatDate } from "@/lib/utils";
import { requireTenantPortalAccess } from "@/lib/session";

interface RecentBooking {
  _id: string;
  bookingNumber: string;
  trip?: { title: string };
  traveler?: { name: string };
  partner?: { businessName: string } | null;
  totalAmount: number;
  status: string;
  createdAt: string;
}

export default async function TenantDashboard() {
  // Pages render in parallel with layouts; guard here too so no tenant
  // queries run when the host has no agency (shared, cached check).
  await requireTenantPortalAccess();
  const [stats, charts, recent, reputation] = await Promise.all([
    getTenantStats(),
    getTenantCharts(),
    getRecentBookings(6),
    getTenantReputationSummary(),
  ]);
  const bookings = recent as RecentBooking[];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Dashboard</h1>
        <p className="text-muted-foreground">Your agency overview & analytics</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Destinations" value={stats.destinations} icon={MapPin} hint={`${stats.activeDestinations} active`} />
        <StatCard label="Packages" value={stats.trips} icon={Plane} hint={`${stats.activeTrips} active`} />
        <StatCard label="Bookings" value={stats.bookings} icon={CalendarCheck} accent="accent" />
        <StatCard label="Gross Revenue" value={formatINR(stats.revenue)} icon={IndianRupee} accent="success" hint={`${formatINR(stats.adminRevenue)} to operator`} />
        <StatCard label="Partners" value={stats.partners} icon={Users} accent="primary" />
        <StatCard label="Travelers" value={stats.travelers} icon={UserCircle} accent="warning" />
        <StatCard label="Average Rating" value={reputation.averageRating ? `${reputation.averageRating}/5` : "—"} icon={Star} accent="warning" hint={`${reputation.total} reviews tracked`} />
        <StatCard label="ORM Attention" value={reputation.unresolved} icon={MessageSquareWarning} accent="accent" hint={`${reputation.negative} negative open`} />
      </div>

   

      <div className="grid gap-6 lg:grid-cols-2">
        <AreaTrendChart title="Booking Trends" data={charts.trend} xKey="month" yKey="bookings" />
        <AreaTrendChart title="Revenue Analytics" data={charts.trend} xKey="month" yKey="revenue" currency color="#00B6F0" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <BarRankChart title="Top Selling Packages" data={charts.topTrips} xKey="name" yKey="bookings" />
        <BarRankChart title="Partner Performance" data={charts.topPartners} xKey="name" yKey="earnings" currency />
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between">
          <CardTitle>Recent Bookings</CardTitle>
          <Button asChild variant="ghost" size="sm">
            <Link href="/lms/bookings">View all</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {bookings.length ? (
            <div className="overflow-x-auto">
              <DataTable columns={[{key:"booking",header:"Booking"},{key:"package",header:"Package"},{key:"traveler",header:"Traveler"},{key:"source",header:"Source"},{key:"amount",header:"Amount"},{key:"status",header:"Status"},{key:"date",header:"Date"}]} rows={[...([bookings.map((b) => (
                    ({id:String(b._id),cells:[<div className="py-3 font-mono text-xs">{b.bookingNumber}</div>,<div className="py-3">{b.trip?.title ?? "—"}</div>,<div className="py-3">{b.traveler?.name ?? "—"}</div>,<div className="py-3 text-muted-foreground">{b.partner?.businessName ?? "Direct"}</div>,<div className="py-3 font-medium">{formatINR(b.totalAmount)}</div>,<div className="py-3"><StatusBadge status={b.status} /></div>,<div className="py-3 text-muted-foreground">{formatDate(b.createdAt)}</div>]})
                  ))].flat().filter(Boolean))]} />
            </div>
          ) : (
            <EmptyState
              icon={CalendarCheck}
              title="No bookings yet"
              description="Bookings will appear here once travelers start booking packages."
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

import { Ticket } from "lucide-react";
import { ActivityBookingRowActions } from "@/components/activity-booking-row-actions";
import { Card, CardContent } from "@/components/card";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { HrmListFilters } from "@/components/hrm-list-filters";
import { StatusBadge } from "@/components/status-badge";
import { ACTIVITY_BOOKING_STATUSES } from "@/lib/constants";
import { listTenantActivityBookings } from "@/lib/dashboard";
import { formatDate, formatINR } from "@/lib/utils";
import type { ActivityBookingDTO } from "@/types";

type SearchParams = Promise<{ search?: string; q?: string; status?: string }>;

export default async function ActivityBookingsPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const search = (params.search ?? params.q ?? "").trim();
  const status = (ACTIVITY_BOOKING_STATUSES as readonly string[]).includes(params.status ?? "") ? params.status! : "";
  const all = await listTenantActivityBookings() as ActivityBookingDTO[];
  const needle = search.toLowerCase();
  const rows = all.filter((booking) => {
    if (status && booking.status !== status) return false;
    if (!needle) return true;
    const title = typeof booking.activity === "string" ? "" : booking.activity?.title ?? "";
    return `${booking.bookingNumber} ${booking.name} ${booking.email} ${booking.phone} ${title}`.toLowerCase().includes(needle);
  });

  return <div className="space-y-5">
    <div><h2 className="text-xl font-bold">Activity Bookings</h2><p className="text-sm text-muted-foreground">{all.length} experience bookings from your website</p></div>
    <HrmListFilters search={search} status={status} statuses={ACTIVITY_BOOKING_STATUSES} placeholder="Search booking, guest, phone or activity" />
    {rows.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable label="bookings" minWidth="min-w-[960px]" columns={[
      { key: "booking", header: "Booking" },
      { key: "activity", header: "Activity" },
      { key: "guest", header: "Guest" },
      { key: "date", header: "Activity date" },
      { key: "guests", header: "Guests / Amount" },
      { key: "status", header: "Status" },
      { key: "actions", header: "Action", actionMenu: false },
    ]} rows={rows.map((booking) => {
      const activity = typeof booking.activity === "string" ? null : booking.activity;
      return { id: String(booking._id), cells: [
        <div key="booking" className="p-4"><p className="font-mono text-xs">{booking.bookingNumber}</p><p className="text-xs text-muted-foreground">{formatDate(booking.createdAt)}</p></div>,
        <div key="activity" className="p-4">{activity ? <p className="font-medium">{activity.title}</p> : <span className="text-muted-foreground">Activity removed</span>}<p className="text-xs text-muted-foreground">{activity?.destination}</p></div>,
        <div key="guest" className="p-4"><p className="font-medium">{booking.name}</p><p className="text-xs text-muted-foreground">{booking.phone}</p></div>,
        <div key="date" className="p-4"><p>{formatDate(booking.activityDate)}</p>{booking.timeSlot ? <p className="text-xs text-muted-foreground">{booking.timeSlot}</p> : null}</div>,
        <div key="guests" className="p-4"><p>{booking.totalParticipants} guest(s)</p><p className="font-semibold">{formatINR(booking.totalAmount)}</p></div>,
        <div key="status" className="flex flex-col items-start gap-1 p-4"><StatusBadge status={booking.status} /><StatusBadge status={booking.paymentStatus} /></div>,
        <div key="actions" data-row-actions="" className="p-4 text-right"><ActivityBookingRowActions booking={booking} /></div>,
      ] };
    })} /></CardContent></Card>
      : <EmptyState icon={Ticket} title={search || status ? "No matching activity bookings" : "No activity bookings yet"} description={search || status ? "Try another search or status." : "Bookings made on your website's activity pages appear here."} />}
  </div>;
}

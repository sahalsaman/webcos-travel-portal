"use client";
import { DataTable } from "@/components/data-table";

import { CalendarCheck, Search,Share2,Download,Pencil } from "lucide-react";
import {
  BookingFilters,
  bookingTripStates,
  getBookingTripState,
  type BookingTripState,
} from "@/components/booking-trip-state-filter";
import { BookingStatusSelect } from "@/components/booking-status-select";
import { EditBookingDrawer } from "@/components/edit-booking-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/button";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { formatDate, formatINR } from "@/lib/utils";
import { useMemo, useState } from "react";
import { useBusinessBrand } from "@/components/business-brand";
import { TableRowActions } from "@/components/table-row-actions";
import { toast } from "sonner";

export interface TenantBookingRow {
  _id: string;
  bookingNumber: string;
  trip?: {
    _id: string;
    title: string;
    destination: string;
    holidayPackage?: boolean;
    startDate?: string;
    endDate?: string;
    totalSeats?: number;
    availableSeats?: number;
  };
  traveler?: { name: string; email: string };
  partner?: { businessName: string } | null;
  travelerDetails: { name?: string; email?: string; phone: string; travellers?: number; notes?: string };
  seats: number;
  totalAmount: number;
  partnerEarnings: number;
  status: string;
  paymentStatus: string;
  travelStartDate?: string;
  travelEndDate?: string;
  createdAt: string;
}

function stateForBooking(booking: TenantBookingRow) {
  const startDate = booking.travelStartDate || booking.trip?.startDate || booking.createdAt;
  const endDate = booking.travelEndDate || booking.trip?.endDate || startDate;
  const fixedDeparture = booking.trip?.holidayPackage === false;
  return getBookingTripState({
    startDate,
    endDate,
    totalSeats: fixedDeparture ? booking.trip?.totalSeats : booking.seats,
    availableSeats: fixedDeparture ? booking.trip?.availableSeats : 0,
  });
}

export function BookingRowActions({ id, bookingNumber, booking }: { id: string; bookingNumber: string; booking: TenantBookingRow }) {
  const brand = useBusinessBrand();

  async function request(url: string, method: string, errorMessage: string) {
  const response = await fetch(url, { method });
  const result = await response.json();

  if (!response.ok || !result.success)
    throw new Error(result.message || errorMessage);

  return result.data;
}

  async function shareBooking() {
    const data = await request(`/api/tenant/bookings/${id}/share`, "POST", "Unable to create share link");
    const url = new URL(data.path, brand.siteUrl).toString();

    if (navigator.share) {
      await navigator.share({
        title: `${brand.name} booking ${bookingNumber}`,
        text: `View your ${brand.name} booking details for ${bookingNumber}.`,
        url,
      });
    } else {
      await navigator.clipboard.writeText(url);
      toast.success("Booking link copied");
    }
  }

  return <TableRowActions label={`Actions for ${bookingNumber}`} actions={[
    { key: "edit", label: "Edit", icon: Pencil, render: () => <EditBookingDrawer booking={booking} menuItem /> },
    { key: "downloadPdf", label: "Download PDF", icon: Download, href: `/api/bookings/${encodeURIComponent(bookingNumber)}/confirmation` },
    { key: "share", label: "Share", icon: Share2, onClick: shareBooking },
  ]} />;
}


export function TenantBookingsList({
  bookings,
  query,
}: {
  bookings: TenantBookingRow[];
  query: string;
}) {
  const [visibleStates, setVisibleStates] = useState<Set<BookingTripState>>(
    () => new Set(bookingTripStates.map((item) => item.state)),
  );
  const [selectedPackage, setSelectedPackage] = useState("all");
  const [search, setSearch] = useState(query);
  const packageOptions = useMemo(() => Array.from(new Map(bookings.flatMap((booking) => booking.trip ? [[booking.trip._id, {
    id: booking.trip._id,
    title: booking.trip.title,
    destination: booking.trip.destination,
  }] as const] : [])).values()), [bookings]);
  const normalizedQuery = search.trim().toLocaleLowerCase();
  const filteredBookings = useMemo(() => bookings.filter((booking) => {
    if (selectedPackage !== "all" && booking.trip?._id !== selectedPackage) return false;
    if (!visibleStates.has(stateForBooking(booking))) return false;
    if (!normalizedQuery) return true;
    return [
      booking.bookingNumber,
      booking.trip?.title,
      booking.trip?.destination,
      booking.traveler?.name,
      booking.traveler?.email,
      booking.travelerDetails?.name,
      booking.travelerDetails?.email,
      booking.travelerDetails?.phone,
    ].some((value) => value?.toLocaleLowerCase().includes(normalizedQuery));
  }), [bookings, normalizedQuery, selectedPackage, visibleStates]);

  function toggleState(state: BookingTripState) {
    setVisibleStates((current) => {
      const next = new Set(current);
      if (next.has(state)) next.delete(state);
      else next.add(state);
      return next;
    });
  }

  function resetStates() {
    setSearch("");
    setSelectedPackage("all");
    setVisibleStates(new Set(bookingTripStates.map((item) => item.state)));
  }

  const filtersChanged = Boolean(search) || selectedPackage !== "all" || visibleStates.size !== bookingTripStates.length;

  return (
    <div className="space-y-4">
      <BookingFilters
        search={search}
        onSearchChange={setSearch}
        packages={packageOptions}
        selectedPackage={selectedPackage}
        onPackageChange={setSelectedPackage}
        selectedStates={visibleStates}
        onStateToggle={toggleState}
        onReset={resetStates}
        resultCount={filteredBookings.length}
        totalCount={bookings.length}
      />

      {filteredBookings.length ? (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <DataTable columns={[{key:"booking",header:"Booking"},{key:"package",header:"Package"},{key:"traveler",header:"Traveler"},{key:"source",header:"Source"},{key:"seats",header:"Seats"},{key:"amount",header:"Amount"},{key:"paymen",header:"Payment"},{key:"status",header:"Status"},{key:"action",header:"Action"}]} rows={[...([filteredBookings.map((booking) => (
                ({id:String(booking._id),cells:[<div className="p-4"><p className="font-mono text-xs">{booking.bookingNumber}</p><p className="text-xs text-muted-foreground">{formatDate(booking.createdAt)}</p></div>,<div className="p-4">{booking.trip?.title ?? "—"}</div>,<div className="p-4"><p className="font-medium">{booking.traveler?.name || booking.travelerDetails?.name}</p><p className="text-xs text-muted-foreground">{booking.travelerDetails?.phone}</p></div>,<div className="p-4 text-muted-foreground">{booking.partner?.businessName ?? "Direct"}{booking.partner && booking.partnerEarnings ? <p className="text-xs">Comm: {formatINR(booking.partnerEarnings)}</p> : null}</div>,<div className="p-4">{booking.seats}</div>,<div className="p-4 font-medium">{formatINR(booking.totalAmount)}</div>,<div className="p-4"><StatusBadge status={booking.paymentStatus} /></div>,<div className="p-4"><BookingStatusSelect id={booking._id} status={booking.status} /></div>,<div className="p-4 text-right"><BookingRowActions id={booking._id} bookingNumber={booking.bookingNumber} booking={booking} /></div>]})
              ))].flat().filter(Boolean))]} />
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          icon={search ? Search : CalendarCheck}
          title="No matching bookings"
          description={search ? `No bookings found for “${search}” with the selected package states.` : "No bookings match the selected package states."}
          action={filtersChanged ? <Button type="button" variant="outline" onClick={resetStates}>Reset filters</Button> : undefined}
        />
      )}
    </div>
  );
}

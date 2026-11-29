"use client";
import { DataTable } from "@/components/data-table";

import { useState } from "react";
import { Eye, Plus, X } from "lucide-react";
import { Button } from "@/components/button";
import { QuotationDrawer } from "@/components/quotation-drawer";
import { TableRowActions } from "@/components/table-row-actions";
import { formatDate, formatINR } from "@/lib/utils";
import type { TripDTO, UserDTO } from "@/types";

type TravelerBooking = {
  _id: string;
  bookingNumber: string;
  trip?: { title?: string; destination?: string } | string;
  seats: number;
  totalAmount: number;
  status: string;
  paymentStatus: string;
  createdAt: string;
};

type Traveler = UserDTO & {
  createdAt?: string;
  bookingCount: number;
  paidAmount: number;
  lastBookingAt?: string | null;
  bookings: TravelerBooking[];
};

export function TravelerDetailDrawer({ travelers, itineraries }: { travelers: Traveler[]; itineraries: TripDTO[] }) {
  const [selected, setSelected] = useState<Traveler | null>(null);

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <DataTable columns={[{key:"traveler",header:"Traveler"},{key:"phone",header:"Phone"},{key:"bookings",header:"Bookings"},{key:"paid-amount",header:"Paid amount"},{key:"last-booking",header:"Last booking"},{key:"actions",header:"Actions"}]} rows={[...([travelers.map((traveler) => (
              ({id:String(traveler._id),cells:[<div className="p-4"><p className="font-medium">{traveler.name}</p><p className="text-xs text-muted-foreground">{traveler.email}</p></div>,<div className="p-4 text-muted-foreground">{traveler.phone || "-"}</div>,<div className="p-4">{traveler.bookingCount}</div>,<div className="p-4 font-medium">{formatINR(traveler.paidAmount)}</div>,<div className="p-4 text-muted-foreground">{traveler.lastBookingAt ? formatDate(traveler.lastBookingAt) : "-"}</div>,<div className="p-4 text-right"><TableRowActions label={`Actions for ${traveler.name}`} actions={[{key:"quotation",label:"Create Quotation",icon:Plus,render:()=> <QuotationDrawer menuItem customer={traveler} customers={travelers} itineraries={itineraries} />},{key:"view",label:"View",icon:Eye,onClick:()=>setSelected(traveler)}]}/></div>]})
            ))].flat().filter(Boolean))]} />
      </div>

      {selected ? (
        <div className="fixed inset-0 z-50 bg-black/35" onClick={() => setSelected(null)}>
          <aside className="ml-auto flex h-full w-full max-w-xl flex-col bg-background shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between border-b border-border p-5">
              <div>
                <h2 className="text-xl font-semibold">{selected.name}</h2>
                <p className="text-sm text-muted-foreground">{selected.email}</p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setSelected(null)}><X className="size-5" /></Button>
            </div>
            <div className="grid gap-3 border-b border-border p-5 text-sm sm:grid-cols-3">
              <div><p className="text-muted-foreground">Phone</p><p className="font-medium">{selected.phone || "-"}</p></div>
              <div><p className="text-muted-foreground">Bookings</p><p className="font-medium">{selected.bookingCount}</p></div>
              <div><p className="text-muted-foreground">Paid</p><p className="font-medium">{formatINR(selected.paidAmount)}</p></div>
            </div>
            <div className="border-b border-border px-5 py-4"><QuotationDrawer customer={selected} customers={travelers} itineraries={itineraries} /></div>
            <div className="flex-1 overflow-y-auto p-5">
              <h3 className="mb-3 font-semibold">Booking history</h3>
              <div className="space-y-3">
                {selected.bookings.length ? selected.bookings.map((booking) => {
                  const trip = typeof booking.trip === "object" ? booking.trip : null;
                  return (
                    <div key={booking._id} className="rounded-lg border border-border p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium">{trip?.title || "Package"}</p>
                          <p className="text-xs text-muted-foreground">{booking.bookingNumber} · {trip?.destination || "-"}</p>
                        </div>
                        <p className="font-semibold">{formatINR(booking.totalAmount)}</p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-2 text-xs text-muted-foreground">
                        <span>{booking.seats} seats</span>
                        <span>{booking.status}</span>
                        <span>{booking.paymentStatus}</span>
                        <span>{formatDate(booking.createdAt)}</span>
                      </div>
                    </div>
                  );
                }) : <p className="text-sm text-muted-foreground">No bookings yet.</p>}
              </div>
            </div>
          </aside>
        </div>
      ) : null}
    </>
  );
}

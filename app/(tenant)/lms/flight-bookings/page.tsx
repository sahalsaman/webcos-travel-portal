import { Plane } from "lucide-react";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import { buildFlightTicket } from "@/lib/flight-ticket";
import { serialize } from "@/lib/utils";
import FlightBooking from "@/models/FlightBooking";
import { EmptyState } from "@/components/empty-state";
import { FlightBookingsTable, type FlightBookingView } from "@/components/tenant/flight-bookings-table";

type Json = Record<string, unknown>;

export default async function FlightBookingsPage() {
  const business = await getBusiness();
  const FlightBookings = await tenantModel(FlightBooking);
  const records = await FlightBookings.collection.find({ businessId: business._id }).sort({ createdAt: -1 }).toArray() as unknown as Json[];

  // Domestic multi-city legs share a groupId; the drawer shows the whole trip.
  const groups = new Map<string, Json[]>();
  records.forEach((record) => { if (record.groupId) groups.set(String(record.groupId), [...(groups.get(String(record.groupId)) || []), record]); });

  const bookings: FlightBookingView[] = records.map((record) => {
    const legs = record.groupId ? [...(groups.get(String(record.groupId)) || [record])].sort((a, b) => Number(a.groupOrder || 0) - Number(b.groupOrder || 0)) : [record];
    let ticket = null;
    try { ticket = buildFlightTicket(legs as never, { multiCity: Boolean(record.groupId) }); } catch { /* incomplete supplier data */ }
    const contact = (record.contactInfo || {}) as Json;
    return serialize({
      id: String(record._id),
      transactionId: Number(record.transactionId),
      tui: String(record.supplierTui || ""),
      groupId: record.groupId ? String(record.groupId) : null,
      amount: Number(record.amount || 0),
      currency: String(record.currency || "INR"),
      status: String(record.status || "itinerary_created"),
      paymentStatus: String(record.paymentStatus || "pending"),
      razorpayPaymentId: record.razorpayPaymentId ? String(record.razorpayPaymentId) : null,
      supplierPaymentError: record.supplierPaymentError ? String(record.supplierPaymentError) : null,
      createdAt: record.createdAt ? new Date(record.createdAt as Date).toISOString() : "",
      contact: { name: [contact.Title, contact.FName, contact.LName].filter(Boolean).join(" "), email: String(contact.Email || ""), mobile: [contact.MobileCountryCode, contact.Mobile].filter(Boolean).join(" "), address: [contact.Address, contact.City, contact.State, contact.PIN].filter(Boolean).join(", ") },
      travellers: ((record.travellers || []) as Json[]).map((person) => ({
        name: [person.Title, person.FName, person.LName].filter(Boolean).join(" "), type: String(person.PTC || ""), gender: String(person.Gender || ""), dob: String(person.DOB || ""),
        nationality: String(person.Nationality || ""), passportNo: String(person.PassportNo || ""), passportExpiry: String(person.PDOE || ""),
      })),
      ticket,
      cancellation: record.cancellation ? { status: String((record.cancellation as Json).status || ""), message: String((record.cancellation as Json).message || ""), refundAmount: (record.cancellation as Json).refundAmount === null || (record.cancellation as Json).refundAmount === undefined ? null : Number((record.cancellation as Json).refundAmount), requestedBy: String((record.cancellation as Json).requestedBy || ""), requestedAt: (record.cancellation as Json).requestedAt ? new Date((record.cancellation as Json).requestedAt as Date).toISOString() : "" } : null,
      refTransactionId: record.refTransactionId ? Number(record.refTransactionId) : null,
      reissuedToTransactionId: record.reissuedToTransactionId ? Number(record.reissuedToTransactionId) : null,
      statusLog: ((record.statusLog || []) as Json[]).map((entry) => ({ at: entry.at ? new Date(entry.at as Date).toISOString() : "", by: String(entry.by || ""), field: String(entry.field || ""), from: String(entry.from || ""), to: String(entry.to || "") })),
    }) as FlightBookingView;
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Flight bookings</h1>
        <p className="text-sm text-muted-foreground">Itineraries created through your Benzy flight integration. Open a booking to see its flights and travellers, refresh it from the airline, or correct its status.</p>
      </div>
      {bookings.length ? <FlightBookingsTable bookings={bookings} siteUrl={storefrontUrl(business.siteUrl)} /> : <EmptyState icon={Plane} title="No flight bookings" description="Bookings from the public flight booking flow appear here." />}
    </div>
  );
}

/**
 * Website the reissue / e-ticket links open. In local development the agency's
 * live website does not have unreleased pages, so links go to the local
 * storefront (DEV_STOREFRONT_URL, default http://localhost:3000).
 */
function storefrontUrl(siteUrl: string) {
  if (process.env.NODE_ENV === "production") return siteUrl;
  return process.env.DEV_STOREFRONT_URL || "http://localhost:3000";
}

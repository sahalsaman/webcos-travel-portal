import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";
import { flightBookingGroup, flightReference, refreshFlightBookingStatus } from "@/lib/flight-booking-lifecycle";
import { buildFlightTicket } from "@/lib/flight-ticket";

type Row = Record<string, unknown> & { _id: unknown; transactionId: number; supplierTui: string; status?: string; paymentStatus?: string; amount?: number; currency?: string };
const pending = new Set(["supplier_payment_submitted", "supplier_booking_in_progress", "supplier_payment_pending_status"]);

export async function POST(request: Request) {
  try {
    const business = await getBusiness();
    const { transactionId, tui } = await request.json();
    if (!Number(transactionId) || !tui) return fail("Flight booking reference is incomplete", 422);
    const FlightBookings = await tenantModel(FlightBooking);
    const booking = await FlightBookings.collection.findOne({ businessId: business._id, transactionId: Number(transactionId), ...flightReference(tui) }) as Row | null;
    if (!booking) return fail("Flight booking was not found", 404);
    const members = await flightBookingGroup(FlightBookings.collection as never, business._id, booking as never) as Row[];
    const legs: Row[] = [];
    for (const member of members) {
      // The browser polls this endpoint while the supplier reports Code 6033 / a
      // non-terminal CurrentStatus. Only Success may advance to RetrieveBooking.
      if (pending.has(String(member.status))) {
        try {
          await refreshFlightBookingStatus(FlightBookings.collection, { _id: member._id, businessId: business._id, transactionId: member.transactionId, supplierTui: member.supplierTui, refTransactionId: (member as { refTransactionId?: number | null }).refTransactionId ?? null });
        } catch (error) {
          // A transient supplier error must not turn a paid itinerary into a
          // failed booking. The next poll retries the documented status call.
          console.error("[flights] itinerary status refresh failed", error instanceof Error ? error.message : error);
        }
      }
      legs.push((await FlightBookings.collection.findOne({ _id: member._id as never, businessId: business._id }) as Row | null) || member);
    }
    const all = (check: (leg: Row) => boolean) => legs.every(check);
    const any = (check: (leg: Row) => boolean) => legs.some(check);
    const status = all((leg) => leg.status === "supplier_confirmed") ? "supplier_confirmed"
      : any((leg) => ["supplier_failed", "supplier_payment_failed"].includes(String(leg.status))) ? "supplier_failed"
      : String(legs[0]?.status || booking.status);
    const paymentStatus = all((leg) => leg.paymentStatus === "paid") ? "paid" : String(legs.find((leg) => leg.paymentStatus !== "paid")?.paymentStatus || booking.paymentStatus);
    return ok({
      transactionId: booking.transactionId,
      amount: legs.reduce((sum, leg) => sum + Number(leg.amount || 0), 0),
      currency: booking.currency || "INR",
      status,
      paymentStatus,
      ticket: buildFlightTicket(legs as never, { multiCity: Boolean(booking.groupId) }),
      legs: legs.map((leg) => ({ transactionId: leg.transactionId, tui: leg.supplierTui, amount: leg.amount, status: leg.status, paymentStatus: leg.paymentStatus, booking: leg.supplierBookingResponse || null, error: leg.supplierPaymentError || null })),
      supplierPayment: booking.supplierPaymentResponse || null,
      supplierStatus: booking.supplierStatusResponse || null,
      booking: booking.supplierBookingResponse || null,
    });
  } catch (error) { return fail(error instanceof Error ? error.message : "Unable to retrieve flight booking status", 502); }
}

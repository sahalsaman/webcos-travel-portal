import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";
import { refreshFlightBookingStatus } from "@/lib/flight-booking-lifecycle";

export async function POST(request: Request) {
  try {
    const business = await getBusiness();
    const { transactionId, tui } = await request.json();
    if (!Number(transactionId) || !tui) return fail("Flight booking reference is incomplete", 422);
    const FlightBookings = await tenantModel(FlightBooking);
    let booking = await FlightBookings.collection.findOne({ businessId: business._id, transactionId: Number(transactionId), supplierTui: String(tui) });
    if (!booking) return fail("Flight booking was not found", 404);
    // The browser polls this endpoint while the supplier reports Code 6033 / a
    // non-terminal CurrentStatus. Only Success may advance to RetrieveBooking.
    if (["supplier_payment_submitted", "supplier_booking_in_progress", "supplier_payment_pending_status"].includes(String(booking.status))) {
      try {
        await refreshFlightBookingStatus(FlightBookings.collection, {
          _id: booking._id,
          businessId: business._id,
          transactionId: booking.transactionId,
          supplierTui: booking.supplierTui,
        });
        booking = await FlightBookings.collection.findOne({ _id: booking._id, businessId: business._id });
        if (!booking) return fail("Flight booking was not found", 404);
      } catch (error) {
        // A transient supplier error must not turn a paid itinerary into a
        // failed booking. The next poll retries the documented status call.
        console.error("[flights] itinerary status refresh failed", error instanceof Error ? error.message : error);
      }
    }
    if (!booking) return fail("Flight booking was not found", 404);
    return ok({ transactionId: booking.transactionId, amount: booking.amount, currency: booking.currency || "INR", status: booking.status, paymentStatus: booking.paymentStatus, supplierPayment: booking.supplierPaymentResponse || null, supplierStatus: booking.supplierStatusResponse || null, booking: booking.supplierBookingResponse || null });
  } catch (error) { return fail(error instanceof Error ? error.message : "Unable to retrieve flight booking status", 502); }
}

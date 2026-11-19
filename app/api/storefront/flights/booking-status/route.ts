import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";

export async function POST(request: Request) {
  try {
    const business = await getBusiness();
    const { transactionId, tui } = await request.json();
    if (!Number(transactionId) || !tui) return fail("Flight booking reference is incomplete", 422);
    const FlightBookings = await tenantModel(FlightBooking);
    const booking = await FlightBookings.collection.findOne({ businessId: business._id, transactionId: Number(transactionId), supplierTui: String(tui) });
    if (!booking) return fail("Flight booking was not found", 404);
    return ok({ transactionId: booking.transactionId, amount: booking.amount, currency: booking.currency || "INR", status: booking.status, paymentStatus: booking.paymentStatus, supplierPayment: booking.supplierPaymentResponse || null, supplierStatus: booking.supplierStatusResponse || null, booking: booking.supplierBookingResponse || null });
  } catch (error) { return fail(error instanceof Error ? error.message : "Unable to retrieve flight booking status", 502); }
}

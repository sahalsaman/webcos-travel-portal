import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import { verifySignature } from "@/lib/razorpay";
import { currentUser } from "@/lib/api";
import { ensureGuestTraveler } from "@/lib/guest-traveler";
import FlightBooking from "@/models/FlightBooking";
import { flightBookingGroup, flightReference, submitFlightGroupPayment } from "@/lib/flight-booking-lifecycle";

export async function POST(request: Request) {
  try {
    const business = await getBusiness();
    const body = await request.json();
    const transactionId = Number(body.transactionId);
    const tui = String(body.tui || "");
    const valid = transactionId && tui && body.razorpay_order_id && body.razorpay_payment_id && body.razorpay_signature
      && await verifySignature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature);
    if (!valid) return fail("Razorpay payment verification failed", 400);

    const FlightBookings = await tenantModel(FlightBooking);
    const booking = await FlightBookings.collection.findOne({ businessId: business._id, transactionId, ...flightReference(tui), razorpayOrderId: body.razorpay_order_id });
    if (!booking) return fail("Flight payment order not found", 404);
    const members = (await flightBookingGroup(FlightBookings.collection as never, business._id, booking as never))
      .filter((member) => (member as { razorpayOrderId?: string }).razorpayOrderId === body.razorpay_order_id);
    if (members.every((member) => ["supplier_confirmed", "confirmed"].includes(String(member.status)))) return ok({ confirmed: true, alreadyConfirmed: true });

    // Guest checkout: create the traveller account for the contact mobile so the
    // customer can sign in with OTP and see this booking. Never blocks ticketing.
    if (!await currentUser().catch(() => null)) {
      await ensureGuestTraveler((booking as { contactInfo?: Record<string, unknown> }).contactInfo).catch((error) => console.error("[flight:guest-account]", error instanceof Error ? error.message : "failed"));
    }

    const results = await submitFlightGroupPayment(FlightBookings.collection as never, business._id, members, { paymentId: body.razorpay_payment_id, signature: body.razorpay_signature });
    return ok({ results, confirmed: results.every((item) => item.confirmed), processing: results.some((item) => item.processing) });
  } catch (error) {
    // Razorpay has already captured the customer payment at this point. Keep
    // the stored payment reference so operations can retry StartPay/refund.
    return fail(error instanceof Error ? error.message : "The airline payment could not be completed", 502);
  }
}

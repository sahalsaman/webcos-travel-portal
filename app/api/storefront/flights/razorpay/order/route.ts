import { createOrder, paymentConfig } from "@/lib/razorpay";
import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";
import { flightBookingGroup, flightReference } from "@/lib/flight-booking-lifecycle";

export async function POST(request: Request) {
  try {
    const business = await getBusiness();
    const { transactionId, tui } = await request.json();
    if (!Number(transactionId) || !tui) return fail("A valid flight itinerary is required", 422);
    const FlightBookings = await tenantModel(FlightBooking);
    const booking = await FlightBookings.collection.findOne({ businessId: business._id, transactionId: Number(transactionId), ...flightReference(tui) });
    if (!booking) return fail("Flight itinerary not found", 404);
    const members = await flightBookingGroup(FlightBookings.collection as never, business._id, booking as never);
    if (members.some((member) => ["supplier_confirmed", "confirmed"].includes(String(member.status)))) return fail("This flight booking has already been confirmed", 409);
    if (members.some((member) => !["pending", "razorpay_created", "failed"].includes(String(member.paymentStatus)))) return fail("Payment for this flight booking is already being processed", 409);
    // Charge the supplier's NetAmount stored at CreateItinerary for every leg.
    const total = members.reduce((sum, member) => sum + Number(member.amount || 0), 0);
    if (!Number.isFinite(total) || total <= 0) return fail("The flight fare is unavailable. Please validate the fare again.", 422);
    const config = await paymentConfig();
    if (!config.configured) return fail("Online payments are not configured for this tenant", 503);
    const order = await createOrder(total, `flight-${transactionId}-${Date.now()}`.slice(0, 40));
    await FlightBookings.collection.updateMany(
      { businessId: business._id, _id: { $in: members.map((member) => member._id) as never[] } },
      { $set: { razorpayOrderId: order.id, paymentStatus: "razorpay_created", updatedAt: new Date() } },
    );
    return ok({ razorpayOrderId: order.id, keyId: config.keyId, amount: total, currency: "INR", transactionId: Number(transactionId) });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unable to create the flight payment order", 502);
  }
}

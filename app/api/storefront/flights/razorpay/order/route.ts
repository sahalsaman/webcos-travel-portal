import { createOrder, paymentConfig } from "@/lib/razorpay";
import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";

export async function POST(request: Request) {
  try {
    const business = await getBusiness();
    const { transactionId, tui, amount } = await request.json();
    const total = Number(amount);
    if (!Number(transactionId) || !tui || !Number.isFinite(total) || total <= 0) return fail("A valid flight itinerary and payment amount are required", 422);
    const FlightBookings = await tenantModel(FlightBooking);
    const booking = await FlightBookings.collection.findOne({ businessId: business._id, transactionId: Number(transactionId), supplierTui: String(tui) });
    if (!booking) return fail("Flight itinerary not found", 404);
    if (["supplier_confirmed", "confirmed"].includes(String(booking.status))) return fail("This flight booking has already been confirmed", 409);
    const config = await paymentConfig();
    if (!config.configured) return fail("Online payments are not configured for this tenant", 503);
    const order = await createOrder(total, `flight-${transactionId}-${Date.now()}`.slice(0, 40));
    await FlightBookings.collection.updateOne({ _id: booking._id, businessId: business._id }, { $set: { razorpayOrderId: order.id, amount: total, paymentStatus: "razorpay_created", updatedAt: new Date() } });
    return ok({ razorpayOrderId: order.id, keyId: config.keyId, amount: total, currency: "INR", transactionId: Number(transactionId) });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unable to create the flight payment order", 502);
  }
}

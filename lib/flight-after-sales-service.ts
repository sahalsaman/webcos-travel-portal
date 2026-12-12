import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import { notifyAdminsAndEmployees } from "@/lib/notifications";
import { afterSalesOptions, afterSalesSettings, cancelSupplierBooking, cancellationSettled, retrieveSupplierBooking, type AfterSalesBooking } from "@/lib/flight-after-sales";
import FlightBooking from "@/models/FlightBooking";

type Json = Record<string, unknown>;
type Booking = AfterSalesBooking & { groupId?: string | null; amount?: number; contactInfo?: Json; travellers?: Json[]; itinerary?: Json };

async function bookings() {
  return await tenantModel(FlightBooking);
}

/**
 * Writes after-sales fields through the driver, scoped to the active business.
 * Mongoose strict mode would silently drop fields a long-running dev server's
 * cached schema does not know yet (cancellation, refTransactionId, ...).
 */
async function updateBooking(id: unknown, update: Json) {
  const business = await getBusiness();
  return (await bookings()).collection.updateOne({ _id: id as never, businessId: business._id }, update);
}

/** A booking and the other legs paid with it (domestic multi-city), first leg first. */
export async function flightGroup(booking: Booking) {
  if (!booking.groupId) return [booking];
  const members = await (await bookings()).find({ groupId: booking.groupId }).sort({ groupOrder: 1, transactionId: 1 }).lean<Booking[]>();
  return members.length ? members : [booking];
}

/**
 * Cancel / reissue options for a booking, read live from Benzy. A pending
 * cancellation is re-checked on the way and closed once Benzy reports the refund.
 */
export async function loadAfterSales(booking: Booking) {
  const business = await getBusiness();
  const retrieved = await retrieveSupplierBooking(booking);
  const settings = await afterSalesSettings(String(business._id), booking.supplierTui);
  let current = booking;
  if (booking.status === "cancellation_requested") {
    const { settled, refundAmount } = cancellationSettled(retrieved);
    if (settled) {
      const cancellation = { ...(booking.cancellation || {}), status: "cancelled", refundAmount, settledAt: new Date() };
      await updateBooking(booking._id, { $set: { status: "cancelled", cancellation, supplierBookingResponse: retrieved, updatedAt: new Date() } });
      current = { ...booking, status: "cancelled", cancellation };
    }
  }
  return { options: afterSalesOptions(current, retrieved, settings), retrieved };
}

/**
 * Cancels every itinerary of the booking group with Benzy. The customer's
 * Razorpay payment is not refunded automatically: it is marked "refund_pending"
 * for the agency to refund once Benzy confirms the refund amount.
 */
export async function cancelFlightGroup(booking: Booking, actor: { by: "traveller" | "agency"; name: string; userId?: string }, remarks: string) {
  const group = await flightGroup(booking);
  const results = [];
  for (const member of group) {
    const { options, retrieved } = await loadAfterSales(member);
    if (!options.canCancel) { results.push({ transactionId: member.transactionId, status: "skipped", message: options.reason }); continue; }
    const outcome = await cancelSupplierBooking(member, retrieved, remarks || `Cancelled by ${actor.by}`, options.autoCancel);
    const status = outcome.status === "failed" ? member.status : outcome.status === "cancelled" ? "cancelled" : "cancellation_requested";
    const cancellation = { status: outcome.status, message: outcome.message, cancellationId: outcome.cancellationId, refundAmount: outcome.refundAmount, requestedAt: new Date(), requestedBy: actor.by, requestedByName: actor.name, remarks, autoCancel: options.autoCancel, autoRefund: options.autoRefund };
    await updateBooking(member._id, {
      $set: { status, cancellation, updatedAt: new Date(), ...(outcome.status !== "failed" && member.paymentStatus === "paid" ? { paymentStatus: "refund_pending" } : {}), ...(outcome.after ? { supplierBookingResponse: outcome.after } : {}) },
      $push: { statusLog: { at: new Date(), by: actor.name, userId: actor.userId ?? "", field: "status", from: String(member.status || ""), to: status } },
    });
    results.push({ transactionId: member.transactionId, status: outcome.status, message: outcome.message, refundAmount: outcome.refundAmount });
  }
  if (actor.by === "traveller" && results.some((item) => item.status !== "skipped")) {
    await notifyAdminsAndEmployees({ type: "booking", title: "Flight cancellation requested", message: `Booking ${booking.transactionId} was cancelled by the traveller. Refund the customer once Benzy confirms the refund amount.`, meta: { transactionId: booking.transactionId, href: "/lms/flight-bookings" } }, "lmsFlightBookings");
  }
  return results;
}

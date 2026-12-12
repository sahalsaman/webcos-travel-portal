import { tenantModel } from "@/lib/tenant-db";
import { notifyAdminsAndEmployees } from "@/lib/notifications";
import Booking from "@/models/Booking";
import Trip from "@/models/Trip";

/** How long an unpaid ONLINE booking keeps its seats. Offline bookings are not expired (the agency follows up). */
export const SEAT_HOLD_MINUTES = 30;
export const seatHoldExpiry = (from = new Date()) => new Date(from.getTime() + SEAT_HOLD_MINUTES * 60_000);

const lastRun = new Map<string, number>();

/**
 * Give back the seats of online bookings whose payment never completed within
 * the hold window (checkout closed, payment failed, browser abandoned). Each
 * booking is released once (atomic update); runs at most once a minute per agency.
 */
export async function releaseExpiredSeatHolds(businessId: unknown, now = new Date()) {
  const key = String(businessId);
  if (now.getTime() - (lastRun.get(key) ?? 0) < 60_000) return 0;
  lastRun.set(key, now.getTime());
  const Bookings = await tenantModel(Booking);
  const expired = await Bookings.collection.find({ businessId, status: "pending", paymentStatus: { $in: ["created", "failed"] }, inventoryReserved: true, holdExpiresAt: { $lt: now } }, { projection: { trip: 1, seats: 1 } }).toArray();
  let released = 0;
  for (const booking of expired) {
    const result = await Bookings.collection.updateOne(
      { _id: booking._id, businessId, status: "pending", paymentStatus: { $in: ["created", "failed"] }, inventoryReserved: true },
      { $set: { status: "cancelled", inventoryReserved: false, holdExpired: true, updatedAt: now } },
    );
    if (!result.modifiedCount) continue;
    await (await tenantModel(Trip)).collection.updateOne({ _id: booking.trip, businessId }, { $inc: { availableSeats: Number(booking.seats) || 0 } });
    released += 1;
  }
  return released;
}

/**
 * A payment that completes after its seat hold expired: take the seats again
 * if they are still free. Otherwise the booking stays paid and confirmed, and
 * the agency is told to resolve the overbooking.
 */
export async function reclaimExpiredHold(businessId: unknown, bookingId: unknown) {
  const Bookings = await tenantModel(Booking);
  const booking = await Bookings.collection.findOne({ _id: bookingId as never, businessId, holdExpired: true, inventoryReserved: false }, { projection: { trip: 1, seats: 1, bookingNumber: 1 } });
  if (!booking) return;
  const seats = Number(booking.seats) || 0;
  const taken = await (await tenantModel(Trip)).collection.updateOne({ _id: booking.trip, businessId, availableSeats: { $gte: seats } }, { $inc: { availableSeats: -seats } });
  await Bookings.collection.updateOne({ _id: booking._id, businessId }, { $set: { inventoryReserved: Boolean(taken.modifiedCount), holdExpired: false } });
  if (!taken.modifiedCount) {
    await notifyAdminsAndEmployees({ type: "booking", title: "Paid booking needs seats", message: `${booking.bookingNumber} was paid after its seat hold expired and the departure has no free seats. Add seats or refund.`, meta: { bookingId: String(booking._id), bookingNumber: String(booking.bookingNumber), href: "/lms/bookings" } }, "lms");
  }
}

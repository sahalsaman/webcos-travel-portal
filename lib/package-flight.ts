import { tenantModel } from "@/lib/tenant-db";
import { flightBookingGroup, flightReference, refreshFlightBookingStatus, submitFlightGroupPayment } from "@/lib/flight-booking-lifecycle";
import { buildFlightTicket } from "@/lib/flight-ticket";
import FlightBooking from "@/models/FlightBooking";
import Booking from "@/models/Booking";

type Json = Record<string, unknown>;
type Member = Json & { _id: unknown; transactionId: number; amount?: number; status?: string; paymentStatus?: string; packageBookingId?: unknown };

/**
 * Package + flights paid together: the storefront holds the flights first
 * (CreateItinerary), then the package booking adds their stored NetAmount to
 * one Razorpay order. Amounts are always read from the stored itineraries.
 */
export async function heldFlightGroup(businessId: unknown, transactionId: number, tui: string) {
  const FlightBookings = await tenantModel(FlightBooking);
  const first = await FlightBookings.collection.findOne({ businessId, transactionId, ...flightReference(tui) });
  if (!first) throw new PackageFlightError("The selected flights are no longer held. Please select the flights again.");
  const members = await flightBookingGroup(FlightBookings.collection as never, businessId, first as never) as unknown as Member[];
  if (members.some((member) => ["supplier_confirmed", "confirmed"].includes(String(member.status)))) throw new PackageFlightError("These flights are already booked.");
  if (members.some((member) => !["pending", "razorpay_created", "failed"].includes(String(member.paymentStatus)))) throw new PackageFlightError("Payment for these flights is already being processed.");
  const amount = members.reduce((sum, member) => sum + Number(member.amount || 0), 0);
  if (!Number.isFinite(amount) || amount <= 0) throw new PackageFlightError("The flight fare is unavailable. Please select the flights again.");
  return { members, amount, transactionIds: members.map((member) => Number(member.transactionId)) };
}

export class PackageFlightError extends Error {}

/** Links the held flights to the package booking and its Razorpay order. */
export async function linkFlightsToPackage(businessId: unknown, members: Member[], bookingId: unknown, orderId: string) {
  const FlightBookings = await tenantModel(FlightBooking);
  await FlightBookings.collection.updateMany(
    { businessId, _id: { $in: members.map((member) => member._id) as never[] } },
    { $set: { razorpayOrderId: orderId, paymentStatus: "razorpay_created", packageBookingId: bookingId, updatedAt: new Date() } },
  );
}

/**
 * After the combined payment is captured (browser verify or webhook): StartPay
 * every linked itinerary. Idempotent — submitFlightGroupPayment claims each
 * itinerary once. A flight failure never undoes the paid package; it is
 * recorded on the booking for the agency (refund / rebook).
 */
export async function submitPackageFlights(businessId: unknown, booking: { _id: unknown; flightTransactionIds?: number[] }, payment: { orderId: string; paymentId: string; signature?: string }) {
  const ids = (booking.flightTransactionIds || []).map(Number).filter(Boolean);
  if (!ids.length) return null;
  const FlightBookings = await tenantModel(FlightBooking);
  const members = await FlightBookings.collection.find({ businessId, transactionId: { $in: ids }, razorpayOrderId: payment.orderId }).sort({ groupOrder: 1 }).toArray();
  if (!members.length) return null;
  let results: Array<{ transactionId: number; confirmed: boolean; processing?: boolean; error?: string }> = [];
  try {
    results = await submitFlightGroupPayment(FlightBookings.collection as never, businessId, members as never, { paymentId: payment.paymentId, signature: payment.signature }) as typeof results;
  } catch (error) {
    results = members.map((member) => ({ transactionId: Number(member.transactionId), confirmed: false, error: error instanceof Error ? error.message : "Airline booking failed" }));
  }
  const flightStatus = results.every((item) => item.confirmed) ? "confirmed" : results.some((item) => item.processing) ? "processing" : "failed";
  await (await tenantModel(Booking)).collection.updateOne({ _id: booking._id as never, businessId }, { $set: { flightStatus, updatedAt: new Date() } });
  return { flightStatus, results };
}

const failedStatuses = new Set(["supplier_failed", "supplier_payment_failed"]);

/**
 * The flights of a package booking as the traveller sees them on the
 * confirmation. Ticketing finishes after the payment page has closed, so legs
 * still in progress are checked with the airline here, and the booking's
 * flightStatus is brought up to date.
 */
export async function packageFlightSummary(businessId: unknown, booking: { _id: unknown; flightTransactionIds?: number[]; flightStatus?: string }) {
  const ids = (booking.flightTransactionIds || []).map(Number).filter(Boolean);
  if (!ids.length) return null;
  const FlightBookings = await tenantModel(FlightBooking);
  const load = () => FlightBookings.collection.find({ businessId, transactionId: { $in: ids } }).sort({ groupOrder: 1, transactionId: 1 }).toArray();
  let rows = await load();
  if (!rows.length) return null;
  const inProgress = rows.filter((row) => row.status === "supplier_booking_in_progress");
  if (inProgress.length) {
    // Bounded: the confirmation page must load even when the airline is slow; the
    // refresh keeps running and the next view shows its result.
    const refresh = Promise.all(inProgress.map((row) => refreshFlightBookingStatus(FlightBookings.collection as never, row as never).catch(() => null)));
    await Promise.race([refresh, new Promise((resolve) => setTimeout(resolve, 4_000))]);
    rows = await load();
  }
  const statuses = rows.map((row) => String(row.status));
  const status = statuses.every((value) => value === "supplier_confirmed") ? "confirmed"
    : statuses.some((value) => failedStatuses.has(value)) ? "failed"
      : statuses.some((value) => value === "supplier_booking_in_progress") ? "processing"
        : statuses.every((value) => value === "cancelled") ? "cancelled"
          : String(booking.flightStatus || "held");
  if (status !== booking.flightStatus) await (await tenantModel(Booking)).collection.updateOne({ _id: booking._id as never, businessId }, { $set: { flightStatus: status, updatedAt: new Date() } });
  const ticket = buildFlightTicket(rows as never, { multiCity: Boolean(rows[0].groupId) });
  return {
    status,
    transactionIds: rows.map((row) => Number(row.transactionId)),
    journeys: ticket.journeys.map((journey) => ({
      label: journey.label, from: journey.from, to: journey.to, fromCity: journey.fromCity, toCity: journey.toCity, departure: journey.departure, arrival: journey.arrival,
      airline: journey.segments[0]?.airline || "", flightNos: journey.segments.map((segment) => segment.flightNo).join(" + "),
      pnr: [...new Set(journey.segments.map((segment) => segment.pnr).filter(Boolean))].join(", "),
    })),
  };
}

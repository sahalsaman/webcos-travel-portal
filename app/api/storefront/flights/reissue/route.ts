import { z } from "zod";
import { BenzyError, callBenzyFlight } from "@/lib/benzy-flight";
import { currentUser, fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import { flightReference } from "@/lib/flight-booking-lifecycle";
import { loadAfterSales } from "@/lib/flight-after-sales-service";
import { missingChecklistField } from "@/lib/flight-checklist";
import { findTravelerFlightBooking } from "@/lib/traveler-bookings";
import FlightBooking from "@/models/FlightBooking";

type Json = Record<string, unknown>;

/**
 * The original booking, for the signed-in traveller who owns it or for anyone
 * holding its supplier TUI (the agency's reissue link and the e-ticket page
 * use the same capability as the booking-status page).
 */
async function originalBooking(transactionId: number, tui: string) {
  const user = await currentUser();
  if (user?.role === "tenant_traveler") {
    const owned = await findTravelerFlightBooking(user.id, transactionId);
    if (owned) return owned as Json & { _id: unknown; transactionId: number; supplierTui: string };
  }
  if (!tui) return null;
  const business = await getBusiness();
  const Bookings = await tenantModel(FlightBooking);
  return await Bookings.collection.findOne({ businessId: business._id, transactionId, ...flightReference(tui) }) as (Json & { _id: unknown; transactionId: number; supplierTui: string }) | null;
}

const paxCounts = (travellers: unknown) => {
  const list = Array.isArray(travellers) ? travellers as Json[] : [];
  const count = (ptc: string) => list.filter((person) => String(person.PTC || "ADT").toUpperCase() === ptc).length;
  return { ADT: Math.max(1, count("ADT")), CHD: count("CHD"), INF: count("INF") };
};

/** Reissue context: the booked journeys, passenger mix and whether online reissue is allowed. */
export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams;
    const transactionId = Number(query.get("transactionId"));
    const booking = transactionId ? await originalBooking(transactionId, query.get("tui") || "") : null;
    if (!booking) return fail("Booking not found", 404);
    const { options } = await loadAfterSales(booking as never);
    const itinerary = (booking.itinerary || {}) as Json;
    return ok({ transactionId, tui: booking.supplierTui, canReissue: options.canReissue, reason: options.reason || (options.canReissue ? "" : "Online date change is not available for this airline."), reissue: options.reissue, fullReissueOnly: options.fullReissueOnly, journeys: options.journeys, pax: paxCounts(booking.travellers), cabin: String(itinerary.Cabin || "E") });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unable to load the booking", 502);
  }
}

/**
 * Books the reissued itinerary. The storefront has already searched with
 * RefID = original TransactionID and priced the new flight with RefID; the
 * new itinerary reuses the original passengers and contact (a date change
 * never changes who travels) and is then paid through the normal payment page.
 */
export async function POST(request: Request) {
  try {
    const body = z.object({ refTransactionId: z.number().int().positive(), refTui: z.string().default(""), tui: z.string().min(10), netAmount: z.number().nonnegative() }).parse(await request.json());
    const original = await originalBooking(body.refTransactionId, body.refTui);
    if (!original) return fail("Booking not found", 404);
    const { options } = await loadAfterSales(original as never);
    if (!options.canReissue) return fail(options.reason || "Online date change is not available for this booking.", 409);
    const previous = (original.itinerary || {}) as Json;
    const itinerary: Json = { ...previous, TUI: body.tui, SSR: [], SSRAmount: 0, NetAmount: body.netAmount, CrossSell: [], RefTransactionID: body.refTransactionId };
    const missing = await missingChecklistField(itinerary);
    if (missing) return fail(missing, 422);
    const created = await callBenzyFlight("create-itinerary", itinerary) as Json;
    const transactionId = Number(created.TransactionID ?? created.TransactionId);
    if (!transactionId) return fail("The flight supplier did not return a transaction ID", 502);
    const business = await getBusiness();
    const tui = String(created.TUI || body.tui);
    const amount = Number(created.NetAmount || 0) || body.netAmount;
    // Driver write: keeps refTransactionId even when a dev server's cached schema predates it.
    const now = new Date();
    await (await tenantModel(FlightBooking)).collection.updateOne(
      { businessId: business._id, transactionId },
      { $set: { supplierTui: tui, groupId: null, groupOrder: 0, status: "itinerary_created", paymentStatus: "pending", contactInfo: original.contactInfo, travellers: original.travellers, itinerary, supplierResponse: created, amount, currency: "INR", refTransactionId: body.refTransactionId, updatedAt: now }, $setOnInsert: { businessId: business._id, transactionId, createdAt: now } },
      { upsert: true },
    );
    return ok({ transactionId, tui, amount });
  } catch (error) {
    if (error instanceof BenzyError) return fail(error.message, 502, { code: error.code });
    if (error instanceof z.ZodError) return fail("Reissue request is incomplete", 422);
    return fail(error instanceof Error ? error.message : "Unable to change the flight", 502);
  }
}

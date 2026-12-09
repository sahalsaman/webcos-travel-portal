import { BenzyError, callBenzyFlight } from "@/lib/benzy-flight";
import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";

type Json = Record<string, unknown>;
// GetTravelCheckList field → CreateItinerary traveller field. Every field the
// checklist marks "1" is mandatory for the airline and must carry a value.
const CHECKLIST_FIELDS: Record<string, { field: string; label: string }> = {
  Nationality: { field: "Nationality", label: "nationality" },
  VisaType: { field: "VisaType", label: "visa type" },
  PDOE: { field: "PDOE", label: "passport expiry date" },
  PLI: { field: "PLI", label: "passport place of issue" },
  PassportNo: { field: "PassportNo", label: "passport number" },
  DOB: { field: "DOB", label: "date of birth" },
  PDOI: { field: "PDOI", label: "passport issue date" },
  PANNo: { field: "PANNo", label: "PAN number" },
};

/** Calls GetTravelCheckList (mandatory before CreateItinerary) and returns the first missing mandatory traveller field. */
async function missingChecklistField(itinerary: Json) {
  const checklist = await callBenzyFlight("travel-checklist", { TUI: itinerary.TUI }) as Json;
  const required = new Set<string>();
  (Array.isArray(checklist.TravellerCheckList) ? checklist.TravellerCheckList as Json[] : []).forEach((entry) => {
    Object.entries(entry).forEach(([key, value]) => { if (Number(value) === 1) required.add(key); });
  });
  for (const traveller of itinerary.Travellers as Json[]) {
    for (const key of required) {
      const rule = CHECKLIST_FIELDS[key];
      if (!rule) continue; // EmigCheck is a yes/no flag (EmigrationCheck), always sent.
      const value = traveller[rule.field];
      if (value === undefined || value === null || String(value).trim() === "") {
        return `${[traveller.FName, traveller.LName].filter(Boolean).join(" ") || "A traveller"}: the airline requires the ${rule.label}.`;
      }
    }
  }
  return null;
}

const validItinerary = (itinerary: Json | undefined) => Boolean(itinerary?.TUI && itinerary?.ContactInfo && Array.isArray(itinerary?.Travellers) && (itinerary.Travellers as unknown[]).length);

/**
 * Creates (holds) one or more supplier itineraries.
 *
 * One-way and round trip send a single itinerary. Benzy books domestic
 * multi-city as independent one-way itineraries, so the storefront sends one
 * per leg; they share a groupId and are paid with one Razorpay order. Selected
 * meals, baggage and seats travel inside each itinerary's SSR array, because
 * CreateItinerary is where Benzy books them.
 */
export async function POST(request: Request) {
  try {
    const business = await getBusiness();
    const body = await request.json() as { itinerary?: Json; itineraries?: Json[] };
    const itineraries = Array.isArray(body.itineraries) ? body.itineraries : body.itinerary ? [body.itinerary] : [];
    if (!itineraries.length || itineraries.length > 6 || !itineraries.every(validItinerary)) return fail("Complete traveller and contact details before continuing", 422);
    const FlightBookings = await tenantModel(FlightBooking);
    const bookings: Array<{ transactionId: number; tui: string; amount: number; created: Json }> = [];
    let groupId: string | null = null;
    // GetTravelCheckList must be checked before CreateItinerary: all fields it
    // marks mandatory have to be filled for every traveller.
    for (const itinerary of itineraries) {
      const missing = await missingChecklistField(itinerary);
      if (missing) return fail(missing, 422);
    }
    for (const [order, itinerary] of itineraries.entries()) {
      const created = await callBenzyFlight("create-itinerary", itinerary) as Json;
      const transactionId = Number(created.TransactionID ?? created.TransactionId);
      const tui = String(created.TUI || itinerary.TUI);
      if (!transactionId) return fail("The flight supplier did not return a transaction ID", 502);
      if (itineraries.length > 1 && !groupId) groupId = `MC-${transactionId}`;
      // The amount charged is the supplier's own NetAmount from this response
      // (airline fare + SSR), never a value supplied by the browser.
      const amount = Number(created.NetAmount || 0) || Number(itinerary.NetAmount || 0) + Number(itinerary.SSRAmount || 0);
      await FlightBookings.findOneAndUpdate(
        { businessId: business._id, transactionId },
        { supplierTui: tui, transactionId, groupId, groupOrder: order, status: "itinerary_created", paymentStatus: "pending", contactInfo: itinerary.ContactInfo, travellers: itinerary.Travellers, itinerary, supplierResponse: created, amount, currency: "INR" },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      );
      bookings.push({ transactionId, tui, amount, created });
    }
    const primary = bookings[0];
    return ok({ transactionId: primary.transactionId, tui: primary.tui, groupId, totalAmount: bookings.reduce((sum, item) => sum + item.amount, 0), bookings, created: primary.created });
  } catch (error) {
    // Supplier validation messages (stale TUI, fare/time change, duplicate
    // booking, missing traveller data) are actionable for the customer.
    if (error instanceof BenzyError) return fail(error.message, 502, { code: error.code });
    return fail(error instanceof Error ? error.message : "Unable to create the flight itinerary", 502);
  }
}

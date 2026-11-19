import { callBenzyFlight } from "@/lib/benzy-flight";
import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";

export async function POST(request: Request) {
  try {
    const business = await getBusiness();
    const { itinerary, payment } = await request.json();
    if (!itinerary?.TUI || !itinerary?.ContactInfo || !Array.isArray(itinerary?.Travellers) || !itinerary.Travellers.length) return fail("Complete traveller and contact details before continuing", 422);
    const created = await callBenzyFlight("create-itinerary", itinerary);
    const transactionId = created.TransactionID ?? created.TransactionId;
    const tui = String(created.TUI || itinerary.TUI);
    if (!transactionId) return fail("The flight supplier did not return a transaction ID", 502);
    await (await tenantModel(FlightBooking)).findOneAndUpdate(
      { businessId: business._id, transactionId: Number(transactionId) },
      { supplierTui: tui, transactionId: Number(transactionId), status: "itinerary_created", paymentStatus: "pending", contactInfo: itinerary.ContactInfo, travellers: itinerary.Travellers, itinerary, supplierResponse: created, amount: Number(itinerary.NetAmount || 0), currency: "INR" },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    );
    if (!payment) return ok({ created, transactionId, tui });
    const paid = await callBenzyFlight("start-pay", { ...payment, TransactionID: transactionId, TUI: tui, NetAmount: payment.NetAmount ?? itinerary.NetAmount });
    return ok({ created, payment: paid, transactionId, tui });
  } catch (error) {
    // The supplier returns actionable validation messages for stale TUI values,
    // fare changes, and missing required traveller data. Preserve that message
    // for the customer instead of turning every case into a generic 500.
    return fail(error instanceof Error ? error.message : "Unable to create the flight itinerary", 502);
  }
}

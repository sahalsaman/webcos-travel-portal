import { BenzyError, callBenzyFlight, type BenzyFlightAction } from "@/lib/benzy-flight";
import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";

// These calls only inspect or reprice an existing supplier search. Booking, payment and
// cancellation remain server-side. RetrieveBooking is not exposed: it returns passenger
// details for any TransactionID, so only ownership-checked routes call it.
const SAFE_STOREFRONT_OPERATIONS = new Set<BenzyFlightAction>(["web-settings", "get-exp-search", "smart-pricer", "get-s-pricer", "travel-checklist", "seat-layout", "flight-info", "ssr", "fare-rule"]);

export async function POST(request: Request, context: RouteContext<"/api/storefront/flights/[operation]">) {
  try {
    await getBusiness();
    const { operation } = await context.params;
    if (!SAFE_STOREFRONT_OPERATIONS.has(operation as BenzyFlightAction)) return fail("This flight operation is not available from the storefront", 403);
    return ok(await callBenzyFlight(operation as BenzyFlightAction, await request.json()));
  } catch (error) {
    // Supplier errors are actionable on the storefront (expired/incorrect TUI,
    // unavailable live fare, or tenant configuration). Do not collapse them
    // into a generic 500 response that makes flight support impossible.
    if (error instanceof BenzyError) return fail(error.message, 502, { code: error.code });
    return fail(error instanceof Error ? error.message : "Unable to complete the flight request", 502);
  }
}

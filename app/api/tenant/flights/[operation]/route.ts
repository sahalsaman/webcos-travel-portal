import { BENZY_FLIGHT_ACTIONS, callBenzyFlight, type BenzyFlightAction } from "@/lib/benzy-flight";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";

export async function POST(request: Request, context: RouteContext<"/api/tenant/flights/[operation]">) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { operation } = await context.params;
    if (!BENZY_FLIGHT_ACTIONS.includes(operation as BenzyFlightAction)) return fail("Unknown flight operation", 404);
    return ok(await callBenzyFlight(operation as BenzyFlightAction, await request.json()));
  } catch (error) { return handleError(error); }
}

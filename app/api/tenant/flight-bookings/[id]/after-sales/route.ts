import mongoose from "mongoose";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { tenantModel } from "@/lib/tenant-db";
import { loadAfterSales } from "@/lib/flight-after-sales-service";
import FlightBooking from "@/models/FlightBooking";

type Ctx = { params: Promise<{ id: string }> };

/** Live cancel / reissue options for one flight booking (agency LMS). */
export async function GET(_request: Request, { params }: Ctx) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return fail("Flight booking not found", 404);
    const booking = await (await tenantModel(FlightBooking)).findById(id).lean();
    if (!booking) return fail("Flight booking not found", 404);
    const { options } = await loadAfterSales(booking as never);
    return ok(options);
  } catch (error) {
    return error instanceof Error && !("status" in error) ? fail(error.message, 502) : handleError(error);
  }
}

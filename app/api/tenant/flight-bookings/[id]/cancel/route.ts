import mongoose from "mongoose";
import { z } from "zod";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { tenantModel } from "@/lib/tenant-db";
import { cancelFlightGroup } from "@/lib/flight-after-sales-service";
import FlightBooking from "@/models/FlightBooking";
import User from "@/models/User";

type Ctx = { params: Promise<{ id: string }> };

/** Cancels the booking (all legs of its group) with Benzy on the agency's behalf. */
export async function POST(request: Request, { params }: Ctx) {
  try {
    const user = await requireApiRole(["tenant", "tenant_employee"]);
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return fail("Flight booking not found", 404);
    const { remarks } = z.object({ remarks: z.string().trim().max(200).default("") }).parse(await request.json().catch(() => ({})));
    const booking = await (await tenantModel(FlightBooking)).findById(id).lean();
    if (!booking) return fail("Flight booking not found", 404);
    const staff = await (await tenantModel(User)).findById(user.id).select("name email").lean<{ name?: string; email?: string }>();
    const results = await cancelFlightGroup(booking as never, { by: "agency", name: staff?.name || staff?.email || "Agency", userId: user.id }, remarks || "Cancelled by agency");
    return ok({ results });
  } catch (error) {
    return error instanceof Error && !("status" in error) ? fail(error.message, 502) : handleError(error);
  }
}

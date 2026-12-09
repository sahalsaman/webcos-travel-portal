import mongoose from "mongoose";
import { getBusiness } from "@/lib/business";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { refreshFlightBookingStatus } from "@/lib/flight-booking-lifecycle";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";

type Ctx = { params: Promise<{ id: string }> };

/** Re-reads the itinerary status (GetItineraryStatus → RetrieveBooking) from Benzy and saves it. */
export async function POST(_request: Request, { params }: Ctx) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { id } = await params;
    if (!/^[a-f\d]{24}$/i.test(id)) return fail("Flight booking not found", 404);
    const business = await getBusiness();
    const FlightBookings = await tenantModel(FlightBooking);
    const booking = await FlightBookings.collection.findOne({ _id: new mongoose.Types.ObjectId(id), businessId: business._id });
    if (!booking) return fail("Flight booking not found", 404);
    if (!booking.supplierTui) return fail("This itinerary has no supplier reference to refresh", 422);
    await refreshFlightBookingStatus(FlightBookings.collection as never, booking as never);
    const updated = await FlightBookings.collection.findOne({ _id: booking._id }, { projection: { status: 1, paymentStatus: 1 } });
    return ok({ status: updated?.status, paymentStatus: updated?.paymentStatus });
  } catch (error) {
    if (error instanceof Error && !(error instanceof Response)) return fail(error.message || "Could not refresh from the airline", 502);
    return handleError(error);
  }
}

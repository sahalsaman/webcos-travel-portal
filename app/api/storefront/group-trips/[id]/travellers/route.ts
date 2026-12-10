import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { tenantModel } from "@/lib/tenant-db";
import Booking from "@/models/Booking";
import Trip from "@/models/Trip";

type Context = { params: Promise<{ id: string }> };

/**
 * Shared departures where travellers meet each other. Private journeys are
 * excluded: who booked them is nobody else's business.
 */
const SHARED_TRIP_CATEGORIES = new Set(["Group Trip", "Strangers", "Work Escape", "Golden Horizons (Senior Care)", "Limitless Access (Mobility Support)"]);

/** Logged-in travellers can see a compact, privacy-conscious preview of who joined a shared departure. */
export async function GET(_request: Request, { params }: Context) {
  try {
    await requireApiRole(["tenant_traveler"]);
    const { id } = await params;
    if (!mongoose.isValidObjectId(id)) return fail("Package not found", 404);
    await connectDB();
    const trip = await (await tenantModel(Trip)).findById(id).select("category holidayPackage").lean<{ category?: string; holidayPackage?: boolean }>();
    // Only fixed departures have a shared group; flexible-date packages are booked per traveller.
    if (!trip || trip.holidayPackage !== false || !SHARED_TRIP_CATEGORIES.has(String(trip.category))) return fail("Package not found", 404);

    const BookingModel = await tenantModel(Booking);
    const filter = { trip: id, paymentStatus: "paid", status: { $nin: ["cancelled", "refunded"] } };
    const [totals, bookings] = await Promise.all([
      BookingModel.aggregate<{ _id: null; travellers: number }>([
        { $match: { ...filter, trip: new mongoose.Types.ObjectId(id) } },
        { $group: { _id: null, travellers: { $sum: "$seats" } } },
      ]),
      BookingModel.find(filter).sort({ createdAt: -1 }).limit(5)
        .populate({ path: "traveler", model: "User", select: "name image" }).lean(),
    ]);

    const avatars = bookings.flatMap((booking) => {
      const traveler = booking.traveler as unknown as { name?: string; image?: string } | null;
      // First name only, so the preview never exposes a full name to other travellers.
      const firstName = traveler?.name?.trim().split(/\s+/)[0];
      return firstName ? [{ name: firstName, image: traveler?.image, confirmed: booking.status === "confirmed" }] : [];
    });
    return ok({ count: totals[0]?.travellers ?? 0, avatars });
  } catch (error) {
    return handleError(error);
  }
}

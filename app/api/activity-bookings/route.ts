import { tenantModel } from "@/lib/tenant-db";
import { connectDB } from "@/lib/db";
import { currentUser, fail, handleError, ok } from "@/lib/api";
import { activityBookingSchema } from "@/lib/validations";
import { shortId } from "@/lib/utils";
import Activity from "@/models/Activity";
import ActivityBooking from "@/models/ActivityBooking";
import { notifyAdminsAndEmployees } from "@/lib/notifications";
import { activityCharge } from "@/lib/package-pricing";

export async function POST(request: Request) {
  try {
    const user = await currentUser();
    const data = activityBookingSchema.parse(await request.json());
    await connectDB();
    const activity = await (await tenantModel(Activity)).findOne({ _id: data.activityId, status: "active", directBooking: { $ne: false } }).lean();
    if (!activity) return fail("This activity is not available", 404);
    const totalParticipants = data.adults + data.children + data.infants;
    // Free children / infants and their prices come from the activity, never from the browser.
    // Season of the activity date; free children / infants and prices come from the activity, never the browser.
    const pricing = activityCharge(activity as never, String(data.activityDate).slice(0, 10), { adults: data.adults, childrenWithoutBed: data.children, infants: data.infants });
    const bookingNumber = shortId("ACT-");
    const booking = await (await tenantModel(ActivityBooking)).create({
      ...data,
      activity: activity._id,
      traveler: user?.role === "tenant_traveler" ? user.id : null,
      activityDate: new Date(`${data.activityDate}T00:00:00.000Z`),
      totalParticipants,
      unitPrice: pricing.adultPrice,
      totalAmount: pricing.amount,
      priceLines: pricing.lines,
      bookingNumber,
    });
    await notifyAdminsAndEmployees({ type: "booking", title: "New activity booking", message: `${bookingNumber} · ${activity.title} · ${data.name}`, meta: { activityBookingId: String(booking._id), href: "/lms/activity-bookings" } }, "lms");
    return ok({ bookingNumber, id: String(booking._id) }, 201);
  } catch (error) { return handleError(error); }
}

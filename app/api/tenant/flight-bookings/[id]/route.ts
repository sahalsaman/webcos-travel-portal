import { z } from "zod";
import { getBusiness } from "@/lib/business";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { FLIGHT_PAYMENT_STATUSES, FLIGHT_SUPPLIER_STATUSES } from "@/lib/flight-booking-statuses";
import { notifyAdminsAndEmployees } from "@/lib/notifications";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";
import User from "@/models/User";

const supplierValues = FLIGHT_SUPPLIER_STATUSES.map(([value]) => value) as [string, ...string[]];
const paymentValues = FLIGHT_PAYMENT_STATUSES.map(([value]) => value) as [string, ...string[]];
const bodySchema = z.object({ status: z.enum(supplierValues).optional(), paymentStatus: z.enum(paymentValues).optional() })
  .refine((data) => data.status || data.paymentStatus, "Choose a status to change");

type Ctx = { params: Promise<{ id: string }> };

/**
 * Manual correction of a flight booking's supplier / payment status by agency
 * staff. Records only: nothing is sent to Benzy or Razorpay. Every change is logged.
 */
export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const user = await requireApiRole(["tenant", "tenant_employee"]);
    const { id } = await params;
    if (!/^[a-f\d]{24}$/i.test(id)) return fail("Flight booking not found", 404);
    const data = bodySchema.parse(await request.json());
    const business = await getBusiness();
    const FlightBookings = await tenantModel(FlightBooking);
    const booking = await FlightBookings.findOne({ _id: id, businessId: business._id }).select("transactionId status paymentStatus").lean<{ transactionId: number; status?: string; paymentStatus?: string }>();
    if (!booking) return fail("Flight booking not found", 404);
    const staff = await (await tenantModel(User)).findById(user.id).select("name email").lean<{ name?: string; email?: string }>();
    const by = staff?.name || staff?.email || "Staff";
    const now = new Date();
    const changes = (["status", "paymentStatus"] as const).filter((field) => data[field] && data[field] !== booking[field]);
    if (!changes.length) return ok({ unchanged: true });
    await FlightBookings.updateOne({ _id: id, businessId: business._id }, {
      $set: Object.fromEntries(changes.map((field) => [field, data[field]])),
      $push: { statusLog: { $each: changes.map((field) => ({ at: now, by, userId: user.id, field, from: booking[field] || "", to: data[field] })) } },
    });
    await notifyAdminsAndEmployees({
      type: "booking",
      title: "Flight booking status changed",
      message: `${by} changed itinerary ${booking.transactionId}: ${changes.map((field) => `${field === "status" ? "supplier" : "payment"} status ${booking[field] || "-"} → ${data[field]}`).join(", ")}.`,
      meta: { flightBookingId: id, href: "/lms/flight-bookings" },
    }, "lms").catch(() => undefined);
    return ok({ id, ...Object.fromEntries(changes.map((field) => [field, data[field]])) });
  } catch (error) {
    if (error instanceof z.ZodError) return fail(error.issues[0]?.message || "Invalid status", 422);
    return handleError(error);
  }
}

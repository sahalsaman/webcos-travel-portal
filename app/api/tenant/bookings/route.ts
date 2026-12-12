import { tenantModel } from "@/lib/tenant-db";
import { connectDB } from "@/lib/db";
import { ok, fail, handleError, requireApiRole } from "@/lib/api";
import { adminManualBookingSchema } from "@/lib/validations";
import { shortId } from "@/lib/utils";
import "@/models";
import Booking from "@/models/Booking";
import Payment from "@/models/Payment";
import Trip from "@/models/Trip";
import User from "@/models/User";
import { isCustomDateTripCategory } from "@/lib/constants";
import { getBusiness } from "@/lib/business";
import { notifyAdminsAndEmployees } from "@/lib/notifications";
import { isFixedDepartureBookingClosed, syncFixedDepartureStatus } from "@/lib/fixed-departure-status";
import { sendBookingWhatsApp } from "@/lib/wabis";
import { queueEmail, sendPackageBookingEmail } from "@/lib/booking-emails";

export async function POST(request: Request) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const body = adminManualBookingSchema.parse(await request.json());
    await connectDB();
    const business = await getBusiness();

    const trip = await (await tenantModel(Trip)).findById(body.tripId);
    if (!trip) return fail("This package is not available for booking", 404);
    await syncFixedDepartureStatus(trip);
    if (trip.status === "completed") return fail("This fixed departure has completed and is no longer available", 404);
    if (isFixedDepartureBookingClosed(trip)) return fail("Bookings are closed because this fixed departure has started", 409);
    if (trip.status !== "active") return fail("This package is not available for booking", 404);
    if (trip.holidayPackage ?? isCustomDateTripCategory(trip.category)) {
      return fail("Custom-date bookings must be created through the customer booking flow", 400);
    }
    if (trip.availableSeats < body.seats) {
      return fail(`Only ${trip.availableSeats} seat(s) left`, 409);
    }

    const travelerEmail = body.travelerDetails.email.toLowerCase();
    const traveler = await (await tenantModel(User)).findOneAndUpdate(
      { email: travelerEmail },
      {
        // Never rewrite an existing customer account (its phone is the OTP login).
        $setOnInsert: {
          email: travelerEmail,
          role: "tenant_traveler",
          businessId: business._id,
          name: body.travelerDetails.name,
          phone: body.travelerDetails.phone,
        },
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    );

    const totalAmount = trip.basePrice * body.seats;
    const bookingNumber = shortId("VOI-");

    const inventory = await (await tenantModel(Trip)).updateOne(
      { _id: trip._id, availableSeats: { $gte: body.seats } },
      { $inc: { availableSeats: -body.seats } },
    );
    if (inventory.modifiedCount !== 1) {
      const current = await (await tenantModel(Trip)).findById(trip._id).select("availableSeats").lean();
      return fail(`Only ${Number(current?.availableSeats || 0)} seat(s) left`, 409);
    }

    let booking;
    try {
      booking = await (await tenantModel(Booking)).create({
        businessId: business._id,
        bookingNumber,
        trip: trip._id,
        traveler: traveler._id,
        travelerDetails: {
          ...body.travelerDetails,
          travellers: body.travelerDetails.travellers || body.seats,
        },
        seats: body.seats,
        travelStartDate: trip.startDate,
        travelEndDate: trip.endDate,
        basePrice: trip.basePrice,
        commission: 0,
        platformFee: 0,
        sellingPrice: trip.basePrice,
        totalAmount,
        partnerEarnings: 0,
        adminEarnings: totalAmount,
        status: body.status,
        paymentStatus: body.paymentStatus,
        inventoryReserved: true,
      });
    } catch (error) {
      await (await tenantModel(Trip)).updateOne({ _id: trip._id }, { $inc: { availableSeats: body.seats } });
      throw error;
    }

    if (["created", "paid", "failed", "refunded"].includes(body.paymentStatus)) {
      const payment = await (await tenantModel(Payment)).create({
        businessId: business._id,
        booking: booking._id,
        amount: totalAmount,
        currency: "INR",
        status: body.paymentStatus,
        notes: { manual: true },
      });
      booking.payment = payment._id;
      await booking.save();
    }

    await notifyAdminsAndEmployees({
      type: "booking",
      title: body.status === "confirmed" || body.paymentStatus === "paid" ? "Booking confirmed" : "New manual booking",
      message: `${booking.bookingNumber} for “${trip.title}” was created with status ${booking.status}.`,
      meta: { bookingId: String(booking._id), bookingNumber: booking.bookingNumber, status: booking.status, href: "/lms/bookings" },
    }, "lms");
    await sendBookingWhatsApp({ phone: booking.travelerDetails.phone, travelerName: booking.travelerDetails.name, bookingNumber: booking.bookingNumber, tripTitle: trip.destination || trip.title, bookingStatus: booking.status, travelStartDate: booking.travelStartDate });
    const manualEmail = booking.toObject();
    queueEmail(() => sendPackageBookingEmail(booking.status === "confirmed" || booking.paymentStatus === "paid" ? "confirmed" : "received", manualEmail, trip.title || trip.destination || "your trip"));

    return ok({ id: String(booking._id), bookingNumber }, 201);
  } catch (err) {
    return handleError(err);
  }
}

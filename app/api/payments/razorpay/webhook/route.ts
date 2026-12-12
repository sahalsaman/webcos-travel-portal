import { reclaimExpiredHold } from "@/lib/seat-holds";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getBusiness, getBusinessCredentials } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import { connectDB } from "@/lib/db";
import Booking from "@/models/Booking";
import Payment from "@/models/Payment";
import FlightBooking from "@/models/FlightBooking";
import Trip from "@/models/Trip";
import { flightBookingGroup, submitFlightGroupPayment } from "@/lib/flight-booking-lifecycle";
import { submitPackageFlights } from "@/lib/package-flight";
import { notifyAdminsAndEmployees } from "@/lib/notifications";
import { sendBookingWhatsApp } from "@/lib/wabis";
import { queueEmail, sendPackageBookingEmail } from "@/lib/booking-emails";

function signatureMatches(payload: string, signature: string | null, secret: string) {
  if (!signature || !secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  try { return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature)); } catch { return false; }
}

export async function POST(request: Request) {
  const payload = await request.text();
  try {
    const business = await getBusiness();
    const credential = (await getBusinessCredentials(business)).find((item) => item.platform === "RAZORPAY_API");
    if (!signatureMatches(payload, request.headers.get("x-razorpay-signature"), credential?.webhookSecret?.trim() || "")) {
      return NextResponse.json({ success: false, message: "Invalid Razorpay webhook signature" }, { status: 400 });
    }
    const event = JSON.parse(payload) as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string } } } };
    const paymentEntity = event.payload?.payment?.entity;
    if (!paymentEntity?.order_id) return NextResponse.json({ success: true, ignored: true });
    await connectDB();
    const PaymentModel = await tenantModel(Payment);
    const BookingModel = await tenantModel(Booking);
    const payment = await PaymentModel.findOne({ razorpayOrderId: paymentEntity.order_id });
    if (!payment) {
      const FlightBookings = await tenantModel(FlightBooking);
      const flight = await FlightBookings.findOne({ razorpayOrderId: paymentEntity.order_id });
      if (!flight) return NextResponse.json({ success: true, ignored: true });
      if (event.event === "payment.failed") { await FlightBookings.collection.updateMany({ businessId: business._id, razorpayOrderId: paymentEntity.order_id, paymentStatus: { $in: ["razorpay_created", "pending"] } }, { $set: { paymentStatus: "failed", razorpayPaymentId: paymentEntity.id, updatedAt: new Date() } }); return NextResponse.json({ success: true }); }
      if (event.event !== "payment.captured" || !paymentEntity.id) return NextResponse.json({ success: true, ignored: true });
      const members = (await flightBookingGroup(FlightBookings.collection as never, business._id, flight.toObject() as never))
        .filter((member) => (member as { razorpayOrderId?: string }).razorpayOrderId === paymentEntity.order_id);
      await submitFlightGroupPayment(FlightBookings.collection as never, business._id, members, { paymentId: paymentEntity.id });
      return NextResponse.json({ success: true });
    }
    if (event.event === "payment.captured") {
      payment.status = "paid";
      payment.razorpayPaymentId = paymentEntity.id;
      await payment.save();
      const previousBooking = await BookingModel.findById(payment.booking).select("status bookingNumber").lean();
      const confirmed = await BookingModel.findOneAndUpdate({ _id: payment.booking, paymentStatus: { $ne: "paid" } }, { $set: { paymentStatus: "paid", status: "confirmed" } }, { new: true });
      if (confirmed) {
        await reclaimExpiredHold(business._id, confirmed._id);
        await notifyAdminsAndEmployees({ type: "payment", title: "Payment received", message: `${confirmed.bookingNumber} was paid successfully.`, meta: { bookingId: String(confirmed._id), bookingNumber: confirmed.bookingNumber, href: "/finance/earnings" } }, "finance");
        if (previousBooking?.status !== confirmed.status) {
          await notifyAdminsAndEmployees({ type: "booking", title: "Booking status changed", message: `${confirmed.bookingNumber} changed from ${previousBooking?.status ?? "unknown"} to ${confirmed.status} after payment.`, meta: { bookingId: String(confirmed._id), bookingNumber: confirmed.bookingNumber, status: confirmed.status, href: "/lms/bookings" } }, "lms");
          const trip = await (await tenantModel(Trip)).findById(confirmed.trip).select("title").lean();
          await sendBookingWhatsApp({ phone: confirmed.travelerDetails.phone, travelerName: confirmed.travelerDetails.name, bookingNumber: confirmed.bookingNumber, tripTitle: trip?.title ?? "your package", bookingStatus: confirmed.status, travelStartDate: confirmed.travelStartDate });
          const confirmedEmail = { ...confirmed.toObject(), confirmationToken: typeof payment.notes?.confirmationToken === "string" ? payment.notes.confirmationToken : undefined };
          queueEmail(() => sendPackageBookingEmail("confirmed", confirmedEmail, trip?.title ?? "your package", business));
        }
      }
      // Package + flights in one order: book the held flights (idempotent per itinerary).
      const packageBooking = await BookingModel.collection.findOne({ _id: payment.booking, businessId: business._id }, { projection: { flightTransactionIds: 1 } });
      if (packageBooking?.flightTransactionIds?.length && paymentEntity.id) {
        await submitPackageFlights(business._id, packageBooking as never, { orderId: paymentEntity.order_id, paymentId: paymentEntity.id });
      }
    } else if (event.event === "payment.failed") {
      const FlightBookings = await tenantModel(FlightBooking);
      await FlightBookings.collection.updateMany({ businessId: business._id, razorpayOrderId: paymentEntity.order_id, paymentStatus: "razorpay_created" }, { $set: { paymentStatus: "failed", updatedAt: new Date() } });
      payment.status = "failed";
      payment.razorpayPaymentId = paymentEntity.id;
      await payment.save();
      await BookingModel.updateOne({ _id: payment.booking, paymentStatus: { $ne: "paid" } }, { $set: { paymentStatus: "failed" } });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[razorpay-webhook]", error);
    return NextResponse.json({ success: false }, { status: 500 });
  }
}

import { callBenzyFlight } from "@/lib/benzy-flight";
import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import { verifySignature } from "@/lib/razorpay";
import FlightBooking from "@/models/FlightBooking";
import { refreshFlightBookingStatus } from "@/lib/flight-booking-lifecycle";

export async function POST(request: Request) {
  try {
    const business = await getBusiness();
    const body = await request.json();
    const transactionId = Number(body.transactionId);
    const tui = String(body.tui || "");
    const valid = transactionId && tui && body.razorpay_order_id && body.razorpay_payment_id && body.razorpay_signature
      && await verifySignature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature);
    if (!valid) return fail("Razorpay payment verification failed", 400);

    const FlightBookings = await tenantModel(FlightBooking);
    const booking = await FlightBookings.collection.findOne({ businessId: business._id, transactionId, supplierTui: tui, razorpayOrderId: body.razorpay_order_id });
    if (!booking) return fail("Flight payment order not found", 404);
    if (["supplier_confirmed", "confirmed"].includes(String(booking.status))) return ok({ confirmed: true, alreadyConfirmed: true });

    const claim = await FlightBookings.collection.updateOne(
      { _id: booking._id, businessId: business._id, paymentStatus: { $in: ["razorpay_created", "razorpay_paid", "pending"] } },
      { $set: { razorpayPaymentId: body.razorpay_payment_id, razorpaySignature: body.razorpay_signature, paymentStatus: "supplier_payment_processing", updatedAt: new Date() } },
    );
    if (!claim.modifiedCount) return ok({ confirmed: false, processing: true });

    const supplierPayment = await callBenzyFlight("start-pay", {
      TransactionID: transactionId, PaymentAmount: 0, NetAmount: Number(booking.amount), TUI: String(booking.supplierTui),
      Hold: false, Promo: null, PaymentType: "", BankCode: "", GateWayCode: "", MerchantID: "", PaymentCharge: 0, ReleaseDate: "",
      OnlinePayment: false, DepositPayment: true,
      Card: { Number: "", Expiry: "", CVV: "", CHName: "", Address: "", City: "", State: "", Country: "", PIN: "", International: false, SaveCard: false, FName: "", LName: "", EMIMonths: "0" },
      VPA: "", CardAlias: "", QuickPay: null, RMSSignature: "", TargetCurrency: "", TargetAmount: 0, ServiceType: "ITI",
    });
    await FlightBookings.collection.updateOne({ _id: booking._id }, { $set: { supplierPaymentResponse: supplierPayment, paymentStatus: "supplier_payment_submitted", updatedAt: new Date() } });

    try {
      const lifecycle = await refreshFlightBookingStatus(FlightBookings.collection, {
        _id: booking._id,
        businessId: business._id,
        transactionId,
        supplierTui: String(supplierPayment.TUI || booking.supplierTui),
      });
      return ok({ supplierPayment, supplierStatus: lifecycle.supplierStatus, supplierBooking: lifecycle.supplierBooking, currentStatus: lifecycle.currentStatus, confirmed: lifecycle.confirmed, processing: !lifecycle.terminal });
    } catch (statusError) {
      await FlightBookings.collection.updateOne({ _id: booking._id }, { $set: { status: "supplier_booking_in_progress", paymentStatus: "supplier_payment_submitted", updatedAt: new Date() } });
      console.error("[flights] supplier booking status check failed", statusError instanceof Error ? statusError.message : statusError);
      return ok({ supplierPayment, currentStatus: "Booking in Progress", confirmed: false, processing: true });
    }
  } catch (error) {
    // Razorpay has already captured the customer payment at this point. Keep
    // the stored payment reference so operations can retry StartPay/refund.
    return fail(error instanceof Error ? error.message : "The airline payment could not be completed", 502);
  }
}

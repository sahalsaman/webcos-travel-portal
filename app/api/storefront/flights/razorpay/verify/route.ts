import { callBenzyFlight } from "@/lib/benzy-flight";
import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import { verifySignature } from "@/lib/razorpay";
import FlightBooking from "@/models/FlightBooking";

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

    const latestTui = String(supplierPayment.TUI || booking.supplierTui);
    let supplierStatus: Record<string, unknown> | null = null;
    let supplierBooking: Record<string, unknown> | null = null;
    try {
      supplierStatus = await callBenzyFlight("itinerary-status", { TransactionID: transactionId, TUI: latestTui });
      supplierBooking = await callBenzyFlight("retrieve-booking", { ReferenceType: "T", TUI: latestTui, ReferenceNumber: String(transactionId) });
      await FlightBookings.collection.updateOne({ _id: booking._id }, { $set: { supplierStatusResponse: supplierStatus, supplierBookingResponse: supplierBooking, status: "supplier_confirmed", paymentStatus: "paid", updatedAt: new Date() } });
    } catch (statusError) {
      await FlightBookings.collection.updateOne({ _id: booking._id }, { $set: { status: "supplier_payment_pending_status", updatedAt: new Date() } });
      console.error("[flights] supplier booking status check failed", statusError instanceof Error ? statusError.message : statusError);
    }
    return ok({ supplierPayment, supplierStatus, supplierBooking, confirmed: Boolean(supplierStatus && supplierBooking) });
  } catch (error) {
    // Razorpay has already captured the customer payment at this point. Keep
    // the stored payment reference so operations can retry StartPay/refund.
    return fail(error instanceof Error ? error.message : "The airline payment could not be completed", 502);
  }
}

import { queueEmail, sendFlightTicketEmail } from "@/lib/booking-emails";
import { callBenzyFlight } from "@/lib/benzy-flight";

type Json = Record<string, unknown>;
type FlightBookingRecord = {
  _id: unknown;
  businessId?: unknown;
  transactionId: number;
  supplierTui: string;
  amount?: number;
  groupId?: string | null;
  paymentStatus?: string;
  status?: string;
  // Set on a reissued (date-changed) booking: the TransactionID it replaces.
  refTransactionId?: number | null;
};
type FlightBookingCollection = {
  updateOne: (filter: Json, update: Json) => Promise<{ modifiedCount?: number } | unknown>;
  find: (filter: Json) => { sort: (sort: Json) => { toArray: () => Promise<unknown[]> } };
};

/**
 * Benzy issues a new TUI at StartPay/GetItineraryStatus, so the TUI the
 * browser holds (from CreateItinerary) stops matching supplierTui. Accept
 * either; the transaction ID plus business still identify the booking.
 */
export const flightReference = (tui: unknown) => ({ $or: [{ supplierTui: String(tui) }, { "supplierResponse.TUI": String(tui) }] });

const normalized = (status: unknown) => String(status || "").trim().toLowerCase();
const supplierPaid = (status: unknown) => normalized(status) === "success";

/** All bookings that share one customer payment (domestic multi-city legs), first leg first. */
export async function flightBookingGroup(collection: FlightBookingCollection, businessId: unknown, booking: FlightBookingRecord) {
  if (!booking.groupId) return [booking];
  const members = await collection.find({ businessId, groupId: booking.groupId }).sort({ groupOrder: 1, transactionId: 1 }).toArray() as FlightBookingRecord[];
  return members.length ? members : [booking];
}

/**
 * Refresh a held itinerary after StartPay.
 *
 * Benzy returns Code 6033 / Booking in Progress from StartPay for asynchronous
 * bookings. GetItineraryStatus must then be called repeatedly until
 * CurrentStatus is Success or Failed. When Benzy already collected the deposit
 * (PaymentStatus Success) a Failed/blank CurrentStatus is still "in progress":
 * their operations team settles it, and the customer must not retry or pay again.
 */
/** Original TransactionID of a reissued booking, from RetrieveBooking Trips[].Journey[].RefTransactionID. */
function supplierRefTransactionId(retrieved: Json) {
  const trips = Array.isArray(retrieved.Trips) ? retrieved.Trips as Json[] : [];
  for (const trip of trips) for (const journey of (Array.isArray(trip.Journey) ? trip.Journey as Json[] : [])) {
    const ref = Number(journey.RefTransactionID || 0);
    if (ref > 0) return ref;
  }
  return 0;
}

export async function refreshFlightBookingStatus(collection: Pick<FlightBookingCollection, "updateOne">, booking: FlightBookingRecord) {
  const supplierStatus = await callBenzyFlight("itinerary-status", {
    TransactionID: booking.transactionId,
    TUI: booking.supplierTui,
  }) as Json;
  const currentStatus = String(supplierStatus.CurrentStatus || "").trim();
  const paymentStatus = String(supplierStatus.PaymentStatus || "").trim();
  const supplierTui = String(supplierStatus.TUI || booking.supplierTui);
  const filter = { _id: booking._id, ...(booking.businessId ? { businessId: booking.businessId } : {}) };

  if (normalized(currentStatus) === "success") {
    const supplierBooking = await callBenzyFlight("retrieve-booking", {
      ReferenceType: "T",
      ServiceType: "FLT",
      TUI: supplierTui,
      ReferenceNumber: String(booking.transactionId),
    }) as Json;
    await collection.updateOne(filter, {
      $set: { supplierTui, supplierStatusResponse: supplierStatus, supplierBookingResponse: supplierBooking, status: "supplier_confirmed", paymentStatus: "paid", updatedAt: new Date() },
    });
    // A confirmed reissue replaces the original ticket: mark the original and link
    // the two. Benzy echoes the original in RetrieveBooking Journey[].RefTransactionID.
    const refTransactionId = booking.refTransactionId || supplierRefTransactionId(supplierBooking);
    if (refTransactionId && refTransactionId !== booking.transactionId) {
      await collection.updateOne(filter, { $set: { refTransactionId } });
      await collection.updateOne({ transactionId: refTransactionId, ...(booking.businessId ? { businessId: booking.businessId } : {}) }, { $set: { status: "reissued", reissuedToTransactionId: booking.transactionId, updatedAt: new Date() } });
    }
    // E-ticket email, once per supplier booking (the flag is claimed atomically).
    // Only on the transition to confirmed: refreshing an older confirmed booking sends nothing.
    const claimed = booking.status === "supplier_confirmed" || booking.status === "reissued" ? null : await collection.updateOne({ ...filter, ticketEmailSentAt: { $exists: false } }, { $set: { ticketEmailSentAt: new Date() } }) as { modifiedCount?: number };
    if (claimed?.modifiedCount) {
      const reader = collection as unknown as { findOne?: (query: Json) => Promise<Record<string, unknown> | null> };
      const leg = reader.findOne ? await reader.findOne(filter) : null;
      if (leg) queueEmail(() => sendFlightTicketEmail(leg));
    }
    return { currentStatus, terminal: true, confirmed: true, supplierStatus, supplierBooking };
  }

  if (normalized(currentStatus) === "failed" && !supplierPaid(paymentStatus)) {
    await collection.updateOne(filter, {
      $set: { supplierTui, supplierStatusResponse: supplierStatus, status: "supplier_failed", paymentStatus: "supplier_failed", updatedAt: new Date() },
    });
    return { currentStatus, terminal: true, confirmed: false, supplierStatus, supplierBooking: null };
  }

  await collection.updateOne(filter, {
    $set: { supplierTui, supplierStatusResponse: supplierStatus, status: "supplier_booking_in_progress", paymentStatus: "supplier_payment_submitted", updatedAt: new Date() },
  });
  return { currentStatus: currentStatus || "Booking in Progress", terminal: false, confirmed: false, supplierStatus, supplierBooking: null };
}

/** StartPay request for one held itinerary, paid from the agency's Benzy deposit. */
function startPayPayload(booking: FlightBookingRecord) {
  return {
    TransactionID: booking.transactionId, PaymentAmount: 0, NetAmount: Number(booking.amount || 0), TUI: String(booking.supplierTui),
    Hold: false, Promo: null, PaymentType: "", BankCode: "", GateWayCode: "", MerchantID: "", PaymentCharge: 0, ReleaseDate: "",
    OnlinePayment: false, DepositPayment: true,
    Card: { Number: "", Expiry: "", CVV: "", CHName: "", Address: "", City: "", State: "", Country: "", PIN: "", International: false, SaveCard: false, FName: "", LName: "", EMIMonths: "0" },
    VPA: "", CardAlias: "", QuickPay: null, RMSSignature: "", TargetCurrency: "", TargetAmount: 0, ServiceType: "ITI",
  };
}

/**
 * After the customer's Razorpay payment is captured, submit every itinerary in
 * the group to Benzy. Each member is claimed atomically, so the browser verify
 * call and the webhook can never StartPay the same itinerary twice.
 */
export async function submitFlightGroupPayment(
  collection: FlightBookingCollection,
  businessId: unknown,
  members: FlightBookingRecord[],
  razorpay: { paymentId: string; signature?: string },
) {
  const results = [];
  for (const member of members) {
    const claim = await collection.updateOne(
      { _id: member._id, businessId, paymentStatus: { $in: ["razorpay_created", "razorpay_paid", "pending"] } },
      { $set: { razorpayPaymentId: razorpay.paymentId, ...(razorpay.signature ? { razorpaySignature: razorpay.signature } : {}), paymentStatus: "supplier_payment_processing", updatedAt: new Date() } },
    ) as { modifiedCount?: number };
    if (!claim.modifiedCount) { results.push({ transactionId: member.transactionId, processing: true, confirmed: false }); continue; }
    try {
      const supplierPayment = await callBenzyFlight("start-pay", startPayPayload(member));
      await collection.updateOne({ _id: member._id, businessId }, { $set: { supplierPaymentResponse: supplierPayment, paymentStatus: "supplier_payment_submitted", updatedAt: new Date() } });
      try {
        const lifecycle = await refreshFlightBookingStatus(collection, { ...member, businessId, supplierTui: String(supplierPayment.TUI || member.supplierTui) });
        results.push({ transactionId: member.transactionId, confirmed: lifecycle.confirmed, processing: !lifecycle.terminal, currentStatus: lifecycle.currentStatus });
      } catch (statusError) {
        await collection.updateOne({ _id: member._id, businessId }, { $set: { status: "supplier_booking_in_progress", updatedAt: new Date() } });
        console.error("[flights] supplier booking status check failed", statusError instanceof Error ? statusError.message : statusError);
        results.push({ transactionId: member.transactionId, confirmed: false, processing: true });
      }
    } catch (paymentError) {
      // Razorpay already captured the customer's money. Keep the payment
      // reference so operations can retry StartPay or refund.
      await collection.updateOne({ _id: member._id, businessId }, { $set: { status: "supplier_payment_failed", paymentStatus: "supplier_payment_failed", supplierPaymentError: paymentError instanceof Error ? paymentError.message : "StartPay failed", updatedAt: new Date() } });
      console.error("[flights] StartPay failed", paymentError instanceof Error ? paymentError.message : paymentError);
      results.push({ transactionId: member.transactionId, confirmed: false, processing: false, error: paymentError instanceof Error ? paymentError.message : "StartPay failed" });
    }
  }
  return results;
}

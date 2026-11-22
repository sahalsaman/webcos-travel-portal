import { callBenzyFlight } from "@/lib/benzy-flight";

type Json = Record<string, unknown>;
type FlightBookingRecord = {
  _id: unknown;
  businessId?: unknown;
  transactionId: number;
  supplierTui: string;
};
type FlightBookingCollection = {
  updateOne: (filter: Json, update: Json) => Promise<unknown>;
};

const terminalSuccess = (status: unknown) => String(status || "").trim().toLowerCase() === "success";
const terminalFailure = (status: unknown) => String(status || "").trim().toLowerCase() === "failed";

/**
 * Refresh a held itinerary after StartPay.
 *
 * Benzy returns Code 6033 / Booking in Progress from StartPay for asynchronous
 * bookings. GetItineraryStatus must then be called repeatedly. Retrieving a
 * booking before CurrentStatus becomes Success can return incomplete details.
 */
export async function refreshFlightBookingStatus(collection: FlightBookingCollection, booking: FlightBookingRecord) {
  const supplierStatus = await callBenzyFlight("itinerary-status", {
    TransactionID: booking.transactionId,
    TUI: booking.supplierTui,
  }) as Json;
  const currentStatus = String(supplierStatus.CurrentStatus || "").trim();
  const supplierTui = String(supplierStatus.TUI || booking.supplierTui);
  const filter = { _id: booking._id, ...(booking.businessId ? { businessId: booking.businessId } : {}) };

  if (terminalSuccess(currentStatus)) {
    const supplierBooking = await callBenzyFlight("retrieve-booking", {
      ReferenceType: "T",
      TUI: supplierTui,
      ReferenceNumber: String(booking.transactionId),
    }) as Json;
    await collection.updateOne(filter, {
      $set: {
        supplierTui,
        supplierStatusResponse: supplierStatus,
        supplierBookingResponse: supplierBooking,
        status: "supplier_confirmed",
        paymentStatus: "paid",
        updatedAt: new Date(),
      },
    });
    return { currentStatus, terminal: true, confirmed: true, supplierStatus, supplierBooking };
  }

  if (terminalFailure(currentStatus)) {
    await collection.updateOne(filter, {
      $set: {
        supplierTui,
        supplierStatusResponse: supplierStatus,
        status: "supplier_failed",
        paymentStatus: "supplier_failed",
        updatedAt: new Date(),
      },
    });
    return { currentStatus, terminal: true, confirmed: false, supplierStatus, supplierBooking: null };
  }

  await collection.updateOne(filter, {
    $set: {
      supplierTui,
      supplierStatusResponse: supplierStatus,
      status: "supplier_booking_in_progress",
      paymentStatus: "supplier_payment_submitted",
      updatedAt: new Date(),
    },
  });
  return { currentStatus: currentStatus || "Booking in Progress", terminal: false, confirmed: false, supplierStatus, supplierBooking: null };
}

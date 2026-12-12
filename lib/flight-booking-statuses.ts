/** Flight booking statuses an agency can set by hand in LMS → Flight bookings (shared by the page and the API). */
export const FLIGHT_SUPPLIER_STATUSES = [
  ["itinerary_created", "Itinerary held"],
  ["supplier_booking_in_progress", "Booking in progress"],
  ["supplier_confirmed", "Confirmed (ticketed)"],
  ["supplier_failed", "Booking failed"],
  ["supplier_payment_failed", "Supplier payment failed"],
  ["cancellation_requested", "Cancellation requested"],
  ["cancelled", "Cancelled"],
  ["reissued", "Reissued (date changed)"],
] as const;

export const FLIGHT_PAYMENT_STATUSES = [
  ["pending", "Pending"],
  ["razorpay_created", "Payment started"],
  ["supplier_payment_processing", "Paid · sending to airline"],
  ["supplier_payment_submitted", "Paid · sent to airline"],
  ["paid", "Paid"],
  ["failed", "Payment failed"],
  ["supplier_failed", "Paid · airline failed"],
  ["supplier_payment_failed", "Paid · supplier payment failed"],
  ["refund_pending", "Refund pending"],
  ["refunded", "Refunded"],
] as const;

export type FlightSupplierStatus = (typeof FLIGHT_SUPPLIER_STATUSES)[number][0];
export type FlightPaymentStatus = (typeof FLIGHT_PAYMENT_STATUSES)[number][0];
export const flightStatusLabel = (value: string | undefined, list: ReadonlyArray<readonly [string, string]>) =>
  list.find(([key]) => key === value)?.[1] || (value || "pending").replaceAll("_", " ");

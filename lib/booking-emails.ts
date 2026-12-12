import { getBusiness, type BusinessRecord } from "@/lib/business";
import { queueEmail, sendAgencyEmail } from "@/lib/brevo";

export { queueEmail };
import { formatDay, formatMoney, renderEmail, type EmailBrand } from "@/lib/email-templates";
import { buildFlightTicket } from "@/lib/flight-ticket";

/**
 * Booking emails from the agency to the traveller (Brevo, agency account).
 * Every function is fire-and-forget safe: it never throws, and it is skipped
 * when the agency has not connected Brevo in Settings → Integrations.
 */
export function agencyBrand(business: BusinessRecord): EmailBrand {
  const phone = business.businessPhone ? `${business.businessPhoneCountryCode || ""} ${business.businessPhone}`.trim() : undefined;
  return { name: business.name, logoUrl: business.logoUrl, color: business.primaryColor, siteUrl: business.siteUrl, email: business.businessEmail, phone };
}
const siteLink = (business: BusinessRecord, path: string) => { try { return new URL(path, business.siteUrl).toString(); } catch { return ""; } };
const travellers = (seats: number) => `${seats} traveller${seats === 1 ? "" : "s"}`;

export type PackageEmailKind = "received" | "enquiry" | "confirmed" | "cancelled" | "refunded" | "status";
type PackageBookingLike = {
  bookingNumber: string; status?: string; paymentStatus?: string; seats?: number; totalAmount?: number; flightAmount?: number; refundAmount?: number;
  travelStartDate?: Date | string | null; travelEndDate?: Date | string | null; confirmationToken?: string;
  travelerDetails?: { name?: string; email?: string };
  rooms?: number;
  priceLines?: Array<{ label: string; count: number; free: number; amount: number }>;
};

export async function sendPackageBookingEmail(kind: PackageEmailKind, booking: PackageBookingLike, tripTitle: string, business?: BusinessRecord) {
  try {
    const agency = business ?? await getBusiness();
    const email = booking.travelerDetails?.email;
    if (!email) return { sent: false, skipped: true };
    const name = booking.travelerDetails?.name || "traveller";
    const total = Number(booking.totalAmount || 0) + Number(booking.flightAmount || 0);
    const status = String(booking.status || "pending").replace(/[_-]/g, " ");
    const copy: Record<PackageEmailKind, { subject: string; title: string; intro: string }> = {
      received: { subject: `Booking received · ${booking.bookingNumber}`, title: "We've received your booking", intro: `Thank you, ${name}. Your booking for ${tripTitle} is saved. ${booking.paymentStatus === "paid" ? "" : "The payment is still pending — our team will contact you with the next steps."}`.trim() },
      enquiry: { subject: `Enquiry received · ${booking.bookingNumber}`, title: "We've received your enquiry", intro: `Thank you, ${name}. Our team will check the travel documents for ${tripTitle} and confirm the price and availability with you. No payment has been taken.` },
      confirmed: { subject: `Booking confirmed · ${booking.bookingNumber}`, title: "Your booking is confirmed", intro: `Great news, ${name}! We've received your payment and your trip ${tripTitle} is confirmed.` },
      cancelled: { subject: `Booking cancelled · ${booking.bookingNumber}`, title: "Your booking was cancelled", intro: `Hi ${name}, your booking for ${tripTitle} has been cancelled. If you have paid, our team will contact you about the refund.` },
      refunded: { subject: `Refund processed · ${booking.bookingNumber}`, title: "Your refund has been processed", intro: `Hi ${name}, the refund for your booking ${tripTitle} has been sent to your original payment method. Banks usually take 5–7 working days to show it.` },
      status: { subject: `Booking update · ${booking.bookingNumber}`, title: `Your booking is ${status}`, intro: `Hi ${name}, the status of your booking for ${tripTitle} is now ${status}.` },
    };
    const lines = booking.priceLines?.filter((line) => line.count) ?? [];
    const rows: Array<[string, string]> = [
      ["Booking number", booking.bookingNumber],
      ["Package", tripTitle],
      ["Travel dates", booking.travelEndDate && formatDay(booking.travelEndDate) !== formatDay(booking.travelStartDate) ? `${formatDay(booking.travelStartDate)} – ${formatDay(booking.travelEndDate)}` : formatDay(booking.travelStartDate)],
      ["Travellers", lines.length > 1 ? lines.map((line) => `${line.count} ${line.label.toLowerCase()}${line.free ? ` (${line.free} free)` : ""}`).join(", ") : travellers(Number(booking.seats || 1))],
      ["Rooms", booking.rooms ? String(booking.rooms) : ""],
      [kind === "refunded" ? "Refund" : kind === "confirmed" ? "Amount paid" : kind === "enquiry" ? "Estimated price" : "Total", formatMoney(kind === "refunded" ? Number(booking.refundAmount || total) : total)],
      ["Status", status.charAt(0).toUpperCase() + status.slice(1)],
    ];
    const link = booking.confirmationToken ? siteLink(agency, `/booking-success?booking=${encodeURIComponent(booking.bookingNumber)}&token=${encodeURIComponent(booking.confirmationToken)}`) : siteLink(agency, "/traveler/bookings");
    const { html, text } = renderEmail({ brand: agencyBrand(agency), ...copy[kind], rows, button: link ? { label: "View your booking", url: link } : undefined, lines: ["Reply to this email if you have any questions."] });
    return await sendAgencyEmail({ to: { email, name }, subject: copy[kind].subject, html, text, replyTo: agency.businessEmail ? { email: agency.businessEmail, name: agency.name } : undefined, tags: ["booking", kind] }, agency);
  } catch (error) {
    console.error("[booking-email] package:", error instanceof Error ? error.message : error);
    return { sent: false };
  }
}

type HotelReservationLike = { trackingNumber: string; customerName?: string; hotelName: string; destination?: string; roomType?: string; rooms?: number; adults?: number; children?: number; infants?: number; guests?: number; checkIn: Date | string; checkOut: Date | string; amount?: number; confirmationToken?: string };

export async function sendHotelBookingEmail(kind: "received" | "confirmed" | "cancelled", reservation: HotelReservationLike, email: string | undefined, business?: BusinessRecord) {
  try {
    if (!email) return { sent: false, skipped: true };
    const agency = business ?? await getBusiness();
    const name = reservation.customerName || "guest";
    const guests = reservation.adults ? [`${reservation.adults} adult${reservation.adults === 1 ? "" : "s"}`, reservation.children ? `${reservation.children} child${reservation.children === 1 ? "" : "ren"}` : "", reservation.infants ? `${reservation.infants} infant${reservation.infants === 1 ? "" : "s"}` : ""].filter(Boolean).join(", ") : `${reservation.guests || 1} guest(s)`;
    const copy = {
      received: { subject: `Stay request received · ${reservation.trackingNumber}`, title: "We've received your stay request", intro: `Thank you, ${name}. We'll confirm your room at ${reservation.hotelName} shortly.` },
      confirmed: { subject: `Stay confirmed · ${reservation.trackingNumber}`, title: "Your stay is booked", intro: `Thank you, ${name}. We've received your payment and your room at ${reservation.hotelName} is booked.` },
      cancelled: { subject: `Stay cancelled · ${reservation.trackingNumber}`, title: "Your stay was cancelled", intro: `Hi ${name}, your reservation at ${reservation.hotelName} has been cancelled.` },
    }[kind];
    const rows: Array<[string, string]> = [
      ["Reference", reservation.trackingNumber],
      ["Hotel", [reservation.hotelName, reservation.destination].filter(Boolean).join(", ")],
      ["Room", `${reservation.rooms || 1} × ${reservation.roomType || "room"}`],
      ["Guests", guests],
      ["Check-in", formatDay(reservation.checkIn)],
      ["Check-out", formatDay(reservation.checkOut)],
      [kind === "confirmed" ? "Amount paid" : "Total", formatMoney(Number(reservation.amount || 0))],
    ];
    const { html, text } = renderEmail({ brand: agencyBrand(agency), ...copy, rows, button: { label: "See your bookings", url: siteLink(agency, "/traveler/bookings") }, lines: ["Reply to this email if you have any questions."] });
    return await sendAgencyEmail({ to: { email, name }, subject: copy.subject, html, text, replyTo: agency.businessEmail ? { email: agency.businessEmail, name: agency.name } : undefined, tags: ["hotel", kind] }, agency);
  } catch (error) {
    console.error("[booking-email] hotel:", error instanceof Error ? error.message : error);
    return { sent: false };
  }
}

/** E-ticket email after the airline confirms a flight booking (one per supplier booking). */
export async function sendFlightTicketEmail(leg: Record<string, unknown>, business?: BusinessRecord) {
  try {
    const agency = business ?? await getBusiness();
    const ticket = buildFlightTicket([leg as never]);
    const email = ticket.contact.email;
    if (!email) return { sent: false, skipped: true };
    const pnrs = [...new Set(ticket.journeys.flatMap((journey) => journey.segments.map((segment) => segment.pnr)).filter(Boolean))];
    const rows: Array<[string, string]> = [
      ["Booking reference", String(leg.transactionId ?? "")],
      ["Airline PNR", pnrs.join(", ") || "Being issued"],
      ...ticket.journeys.map((journey): [string, string] => [journey.label || "Flight", `${journey.fromCity || journey.from} → ${journey.toCity || journey.to} · ${journey.departure.replace("T", " ").slice(0, 16)}`]),
      ["Passengers", ticket.passengers.map((passenger) => passenger.name).join(", ")],
      ["Amount", formatMoney(Number(leg.amount || ticket.fare.total || 0), ticket.currency || "INR")],
    ];
    const tui = String((leg.supplierResponse as { TUI?: string } | undefined)?.TUI || leg.supplierTui || "");
    const link = siteLink(agency, `/flights/booking-status?transactionId=${encodeURIComponent(String(leg.transactionId))}&tui=${encodeURIComponent(tui)}`);
    const name = ticket.contact.name || "traveller";
    const subject = `Flight confirmed · PNR ${pnrs[0] || leg.transactionId}`;
    const { html, text } = renderEmail({ brand: agencyBrand(agency), title: "Your flight is confirmed", intro: `Hi ${name}, the airline has confirmed your booking. Carry a valid photo ID and check in online before you fly.`, rows, button: link ? { label: "View e-ticket", url: link } : undefined });
    return await sendAgencyEmail({ to: { email, name }, subject, html, text, replyTo: agency.businessEmail ? { email: agency.businessEmail, name: agency.name } : undefined, tags: ["flight", "ticket"] }, agency);
  } catch (error) {
    console.error("[booking-email] flight:", error instanceof Error ? error.message : error);
    return { sent: false };
  }
}

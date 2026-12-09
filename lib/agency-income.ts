import { tenantModel } from "@/lib/tenant-db";
import { serialize } from "@/lib/utils";
import "@/models";
import ActivityBooking from "@/models/ActivityBooking";
import Booking from "@/models/Booking";
import FlightBooking from "@/models/FlightBooking";
import HotelReservation from "@/models/HotelReservation";
import Invoice from "@/models/Invoice";
import TicketTracking from "@/models/TicketTracking";

export const INCOME_CATEGORIES = ["holiday", "flight", "hotel", "transportation", "activity", "other"] as const;
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];

export type IncomeRow = {
  id: string;
  category: IncomeCategory;
  reference: string;
  title: string;
  subtitle: string;
  customer: string;
  source: string;
  /** What the customer paid. */
  amount: number;
  /** The agency's share of it (holiday packages pay partner commission out of the amount). */
  income: number;
  date: string;
};

type Json = Record<string, unknown>;
const text = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const num = (value: unknown) => Number(value || 0) || 0;
const day = (value: unknown) => (value ? new Date(value as string).toISOString() : "");

/**
 * Every income of the agency in one list: paid holiday packages, flights
 * (online Benzy bookings and manually tracked flight tickets), hotels,
 * transportation tickets (train, bus, cruise), activities and other paid items.
 */
export async function listAgencyIncome(): Promise<IncomeRow[]> {
  const [Bookings, Flights, Hotels, Activities, Tickets, Invoices] = await Promise.all([
    tenantModel(Booking), tenantModel(FlightBooking), tenantModel(HotelReservation), tenantModel(ActivityBooking), tenantModel(TicketTracking), tenantModel(Invoice),
  ]);
  const [packages, flights, hotels, activities, tickets, invoices] = await Promise.all([
    Bookings.find({ paymentStatus: "paid" })
      .populate({ path: "trip", model: "Trip", select: "title destination" })
      .populate({ path: "partner", model: "Partner", select: "businessName" })
      .select("bookingNumber trip partner travelerDetails totalAmount adminEarnings createdAt").lean<Json[]>(),
    // The customer paid through Razorpay (a held or failed payment is not income).
    Flights.find({ razorpayPaymentId: { $nin: [null, ""] }, paymentStatus: { $nin: ["pending", "razorpay_created", "failed", "refunded"] } })
      .select("transactionId groupId groupOrder contactInfo supplierResponse.Trips amount currency status createdAt").sort({ groupOrder: 1 }).lean<Json[]>(),
    Hotels.find({ $or: [{ paymentStatus: "paid" }, { paymentStatus: { $ne: "refunded" }, status: { $in: ["confirmed", "checked_in", "checked_out"] } }] })
      .select("trackingNumber confirmationNumber customerName hotelName destination checkIn checkOut amount price createdAt").lean<Json[]>(),
    Activities.find({ paymentStatus: "paid" })
      .populate({ path: "activity", model: "Activity", select: "title destination" })
      .select("bookingNumber activity name activityDate totalAmount createdAt").lean<Json[]>(),
    Tickets.find({ status: { $in: ["booked", "ticketed"] }, amount: { $gt: 0 } })
      .select("trackingNumber referenceNumber customerName ticketType provider origin destination departureAt amount createdAt").lean<Json[]>(),
    Invoices.find({ status: "paid" }).select("invoiceNumber customerName description amount bookingNumber issueDate createdAt").lean<Json[]>(),
  ]);

  const rows: IncomeRow[] = [];
  packages.forEach((b) => {
    const trip = (b.trip || {}) as Json; const partner = b.partner as Json | null; const traveler = (b.travelerDetails || {}) as Json;
    rows.push({ id: `holiday-${b._id}`, category: "holiday", reference: text(b.bookingNumber), title: text(trip.title) || "Holiday package", subtitle: text(trip.destination), customer: text(traveler.name), source: text(partner?.businessName) || "Direct", amount: num(b.totalAmount), income: num(b.adminEarnings), date: day(b.createdAt) });
  });

  // Domestic multi-city legs are one booking paid together.
  const flightGroups = new Map<string, Json[]>();
  flights.forEach((leg) => { const key = text(leg.groupId) || text(leg.transactionId); flightGroups.set(key, [...(flightGroups.get(key) || []), leg]); });
  flightGroups.forEach((legs) => {
    const first = legs[0]; const contact = (first.contactInfo || {}) as Json;
    // "DEL → BOM, BOM → DEL" from the supplier itinerary of every leg.
    const route = legs.flatMap((leg) => {
      const trips = ((leg.supplierResponse as Json | undefined)?.Trips as Json[] | undefined) || [];
      return trips.map((trip) => {
        const segments = ((trip.Journey as Json[] | undefined)?.[0]?.Segments as Json[] | undefined) || [];
        const firstFlight = (segments[0]?.Flight || {}) as Json; const lastFlight = (segments[segments.length - 1]?.Flight || {}) as Json;
        return firstFlight.DepartureCode ? `${text(firstFlight.DepartureCode)} → ${text(lastFlight.ArrivalCode)}` : "";
      }).filter(Boolean);
    });
    const amount = legs.reduce((sum, leg) => sum + num(leg.amount), 0);
    rows.push({
      id: `flight-${text(first.transactionId)}`, category: "flight", reference: legs.map((leg) => text(leg.transactionId)).join(", "),
      title: route.join(", ") || "Flight booking", subtitle: legs.length > 1 ? `Multi-city · ${legs.length} flights` : route.length > 1 ? "Round trip" : "One way",
      customer: [text(contact.FName), text(contact.LName)].filter(Boolean).join(" "), source: "Online (Benzy)", amount, income: amount, date: day(first.createdAt),
    });
  });

  hotels.forEach((h) => {
    const amount = num(h.amount) || num(h.price);
    rows.push({ id: `hotel-${h._id}`, category: "hotel", reference: text(h.confirmationNumber) || text(h.trackingNumber), title: text(h.hotelName), subtitle: [text(h.destination), h.checkIn ? `${new Date(h.checkIn as string).toLocaleDateString("en-IN")} – ${new Date(h.checkOut as string).toLocaleDateString("en-IN")}` : ""].filter(Boolean).join(" · "), customer: text(h.customerName), source: "Hotel", amount, income: amount, date: day(h.createdAt) });
  });

  activities.forEach((a) => {
    const activity = (a.activity || {}) as Json;
    rows.push({ id: `activity-${a._id}`, category: "activity", reference: text(a.bookingNumber), title: text(activity.title) || "Activity", subtitle: [text(activity.destination), a.activityDate ? new Date(a.activityDate as string).toLocaleDateString("en-IN") : ""].filter(Boolean).join(" · "), customer: text(a.name), source: "Activity", amount: num(a.totalAmount), income: num(a.totalAmount), date: day(a.createdAt) });
  });

  tickets.forEach((t) => {
    const type = text(t.ticketType);
    const category: IncomeCategory = type === "flight" ? "flight" : type === "other" ? "other" : "transportation";
    rows.push({ id: `ticket-${t._id}`, category, reference: text(t.referenceNumber) || text(t.trackingNumber), title: `${type.charAt(0).toUpperCase()}${type.slice(1)} ticket · ${text(t.provider)}`, subtitle: `${text(t.origin)} → ${text(t.destination)}`, customer: text(t.customerName), source: "Ticket desk", amount: num(t.amount), income: num(t.amount), date: day(t.departureAt || t.createdAt) });
  });

  // Paid invoices that are not for a booking already counted above.
  const counted = new Set(rows.map((row) => row.reference).filter(Boolean));
  invoices.filter((i) => !text(i.bookingNumber) || !counted.has(text(i.bookingNumber))).forEach((i) => {
    rows.push({ id: `invoice-${i._id}`, category: "other", reference: text(i.invoiceNumber), title: text(i.description) || "Invoice", subtitle: text(i.bookingNumber) ? `Booking ${text(i.bookingNumber)}` : "", customer: text(i.customerName), source: "Invoice", amount: num(i.amount), income: num(i.amount), date: day(i.issueDate || i.createdAt) });
  });

  return serialize(rows.sort((a, b) => b.date.localeCompare(a.date)));
}

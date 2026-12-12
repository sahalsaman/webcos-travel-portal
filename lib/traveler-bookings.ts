import { tenantModel } from "@/lib/tenant-db";
import { serialize } from "@/lib/utils";
import { buildFlightTicket } from "@/lib/flight-ticket";
import { airlineLogoUrl } from "@/lib/airline-logos";
import "@/models";
import ActivityBooking from "@/models/ActivityBooking";
import Booking from "@/models/Booking";
import FlightBooking from "@/models/FlightBooking";
import HotelReservation from "@/models/HotelReservation";
import User from "@/models/User";

type Json = Record<string, unknown>;

/** Vehicles used by a package: transport is planned per itinerary day; each vehicle is listed once. */
function packageVehicles(trip: Json | null | undefined) {
  const days = Array.isArray(trip?.itinerary) ? trip!.itinerary as Json[] : [];
  const seen = new Set<string>();
  return days.flatMap((day) => (Array.isArray(day.transports) ? day.transports as Json[] : []))
    .map((item) => item.vehicle_id as Json | null)
    .filter((vehicle): vehicle is Json => Boolean(vehicle && typeof vehicle === "object" && !seen.has(String(vehicle._id)) && seen.add(String(vehicle._id))));
}

/**
 * Every booking of one traveller for "My bookings". Bookings that were made
 * before signing in are matched by the account's OTP-verified phone number
 * (and by email only for accounts without a phone).
 */
/** After-sales states win over the ticket's own status (a cancelled ticket still reads as issued). */
function flightStatus(stored: unknown, ticketStatus: string) {
  return ({ cancelled: "Cancelled", cancellation_requested: "Cancellation requested", reissued: "Reissued (date changed)" } as Record<string, string>)[String(stored)] ?? ticketStatus;
}
const flightPayment = (value: unknown) => (value === "refund_pending" ? "refund pending" : String(value ?? ""));

export async function getTravelerAllBookings(userId: string) {
  const user = await (await tenantModel(User)).findById(userId).select("email phone").lean<{ email?: string; phone?: string }>();
  if (!user) return { packages: [], flights: [], hotels: [], activities: [], transports: [] };
  const digits = String(user.phone || "").replace(/\D/g, "");
  const local = digits.length > 10 ? digits.slice(-10) : digits;
  const phones = [...new Set([user.phone, digits && `+${digits}`, digits, local].filter(Boolean) as string[])];
  const email = !digits && user.email && !/@phone\./.test(user.email) ? user.email.toLowerCase() : "";

  const [Bookings, Activities, Hotels, Flights] = await Promise.all([tenantModel(Booking), tenantModel(ActivityBooking), tenantModel(HotelReservation), tenantModel(FlightBooking)]);
  const [packages, activities, hotels, flightRows] = await Promise.all([
    Bookings.find({ traveler: userId }).sort({ createdAt: -1 })
      .populate({ path: "trip", model: "Trip", select: "title destination images slug startDate endDate durationDays itinerary.transports", populate: { path: "itinerary.transports.vehicle_id", model: "Vehicle", select: "name vehicleType image passengerCapacity vehicles" } })
      .lean<Json[]>(),
    Activities.find({ $or: [{ traveler: userId }, ...(phones.length ? [{ phone: { $in: phones } }] : []), ...(email ? [{ email }] : [])] }).sort({ activityDate: -1 })
      .populate({ path: "activity", model: "Activity", select: "title images destination duration" }).lean<Json[]>(),
    Hotels.find({ $or: [{ customer: userId }, ...(phones.length ? [{ phone: { $in: phones } }] : [])] }).sort({ checkIn: -1 })
      .select("trackingNumber confirmationNumber hotel hotelName destination checkIn checkOut rooms guests roomType mealPlan amount price status paymentStatus createdAt").populate({ path: "hotel", model: "Hotel", select: "images" }).lean<Json[]>(),
    (local || email) ? Flights.find({
      // A held itinerary that was never paid is not a booking.
      paymentStatus: { $nin: ["pending", "razorpay_created", "failed"] },
      $or: [...(local ? [{ "contactInfo.Mobile": { $in: [local, digits] } }] : []), ...(email ? [{ "contactInfo.Email": email }] : [])],
    }).sort({ createdAt: -1 }).lean<Json[]>() : Promise.resolve([] as Json[]),
  ]);

  // Domestic multi-city legs share a groupId and are one booking.
  const groups = new Map<string, Json[]>();
  flightRows.forEach((row) => { const key = String(row.groupId || row.transactionId); groups.set(key, [...(groups.get(key) || []), row]); });
  const flights = [...groups.values()].map((legs) => {
    const ordered = [...legs].sort((a, b) => Number(a.groupOrder || 0) - Number(b.groupOrder || 0));
    const ticket = buildFlightTicket(ordered as never, { multiCity: Boolean(ordered[0].groupId) });
    const first = ordered[0];
    return {
      transactionId: first.transactionId, tui: first.supplierTui, status: flightStatus(first.status, ticket.status), paymentStatus: flightPayment(first.paymentStatus),
      amount: ordered.reduce((sum, leg) => sum + Number(leg.amount || 0), 0), currency: first.currency || "INR", bookedOn: first.createdAt,
      travellers: ticket.passengers.length,
      journeys: ticket.journeys.map((journey) => ({ label: journey.label, from: journey.from, to: journey.to, fromCity: journey.fromCity, toCity: journey.toCity, departure: journey.departure, arrival: journey.arrival, stops: journey.stops, airline: journey.segments[0]?.airline || "", airlineCode: journey.segments[0]?.airlineCode || "", flightNo: journey.segments.map((segment) => segment.flightNo).join(" + "), pnr: [...new Set(journey.segments.map((segment) => segment.pnr).filter(Boolean))].join(", ") })),
    };
  });

  // Transport is part of a holiday package (the package's vehicles), not a separate booking.
  const transports = packages.flatMap((booking) => {
    const trip = booking.trip as Json | null;
    const vehicles = packageVehicles(trip);
    return vehicles.map((vehicle) => ({
      bookingNumber: booking.bookingNumber, status: booking.status, packageTitle: trip?.title, packageSlug: trip?.slug, destination: trip?.destination,
      startDate: booking.travelStartDate || trip?.startDate, endDate: booking.travelEndDate || trip?.endDate,
      vehicle: { name: vehicle.name, type: vehicle.vehicleType, image: vehicle.image, capacity: vehicle.passengerCapacity, units: Array.isArray(vehicle.vehicles) ? (vehicle.vehicles as Json[]).map((unit) => [unit.numberOfVehicles, unit.name || unit.type].filter(Boolean).join(" × ")).filter(Boolean) : [] },
    }));
  });

  return serialize({ packages, flights, hotels, activities, transports });
}

export type TravelerBookingKind = "package" | "flight" | "hotel" | "activity";
type DetailItem = { label: string; value: string };
type DetailTraveller = { name: string; type: string; details: DetailItem[] };

const str = (value: unknown) => (value === null || value === undefined ? "" : String(value)).trim();
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The same phone/email ownership rules as getTravelerAllBookings, for one record. */
async function travelerScope(userId: string) {
  const user = await (await tenantModel(User)).findById(userId).select("email phone").lean<{ email?: string; phone?: string }>();
  if (!user) return null;
  const digits = String(user.phone || "").replace(/\D/g, "");
  const local = digits.length > 10 ? digits.slice(-10) : digits;
  const phones = [...new Set([user.phone, digits && `+${digits}`, digits, local].filter(Boolean) as string[])];
  const email = !digits && user.email && !/@phone\./.test(user.email) ? user.email.toLowerCase() : "";
  return { digits, local, phones, email };
}

/**
 * One booking of the signed-in traveller with its traveller details, for the
 * Voibee booking detail page. Returns null when the booking is not theirs.
 */
export async function getTravelerBookingDetail(userId: string, kind: TravelerBookingKind, reference: string) {
  const scope = await travelerScope(userId);
  if (!scope || !reference) return null;
  const { digits, local, phones, email } = scope;

  if (kind === "package") {
    const booking = await (await tenantModel(Booking)).findOne({ bookingNumber: reference, traveler: userId })
      .populate({ path: "trip", model: "Trip", select: "title destination images slug startDate endDate durationDays inclusions itinerary.transports", populate: { path: "itinerary.transports.vehicle_id", model: "Vehicle", select: "name vehicleType passengerCapacity" } })
      .lean<Json>();
    if (!booking) return null;
    const trip = (booking.trip ?? {}) as Json;
    const details = (booking.travelerDetails ?? {}) as Json;
    const children = Number(details.childrenWithBed || 0) + Number(details.childrenWithoutBed || 0);
    const party = [plural(Number(details.adults ?? details.travellers ?? 1), "adult"), children ? plural(children, "child") : "", Number(details.infants) ? plural(Number(details.infants), "infant") : ""].filter(Boolean).join(", ");
    const vehicles = packageVehicles(trip);
    return serialize({
      kind, reference: str(booking.bookingNumber), title: str(trip.title) || "Holiday package", subtitle: str(trip.destination),
      image: Array.isArray(trip.images) ? str(trip.images[0]) : "", link: trip.slug ? `/packages/${trip.slug}` : "",
      status: str(booking.status), paymentStatus: str(booking.paymentStatus), bookedOn: booking.createdAt,
      startDate: booking.travelStartDate || trip.startDate || null, endDate: booking.travelEndDate || trip.endDate || null,
      amount: Number(booking.totalAmount || 0), currency: "INR",
      contact: { name: str(details.name), email: str(details.email), phone: str(details.phone) },
      partySummary: party,
      travellers: [{ name: str(details.name), type: "Lead traveller", details: [
        { label: "Phone", value: str(details.phone) }, { label: "Email", value: str(details.email) },
        { label: "Pickup location", value: str(details.departureCity) },
        { label: "Travelling from", value: str(details.fromAirport) },
      ].filter((item) => item.value) }] as DetailTraveller[],
      sections: [
        { title: "Trip", items: [
          { label: "Travellers", value: party }, { label: "Seats", value: str(booking.seats) },
          { label: "Duration", value: trip.durationDays ? plural(Number(trip.durationDays), "day") : "" },
          { label: "Transport", value: vehicles.map((vehicle) => [vehicle.name, vehicle.vehicleType].filter(Boolean).join(" · ")).join(", ") },
          { label: "Notes", value: str(details.notes) },
        ].filter((item) => item.value) },
      ],
      journeys: [],
    });
  }

  if (kind === "activity") {
    const or = [{ traveler: userId }, ...(phones.length ? [{ phone: { $in: phones } }] : []), ...(email ? [{ email }] : [])];
    const booking = await (await tenantModel(ActivityBooking)).findOne({ bookingNumber: reference, $or: or })
      .populate({ path: "activity", model: "Activity", select: "title images destination duration slug" }).lean<Json>();
    if (!booking) return null;
    const activity = (booking.activity ?? {}) as Json;
    const party = [plural(Number(booking.adults || 0), "adult"), Number(booking.children) ? plural(Number(booking.children), "child") : ""].filter(Boolean).join(", ");
    return serialize({
      kind, reference: str(booking.bookingNumber), title: str(activity.title) || "Activity", subtitle: str(activity.destination),
      image: Array.isArray(activity.images) ? str(activity.images[0]) : "", link: activity.slug ? `/activities/${activity.slug}` : "",
      status: str(booking.status), paymentStatus: str(booking.paymentStatus), bookedOn: booking.createdAt,
      startDate: booking.activityDate || null, endDate: null, amount: Number(booking.totalAmount || 0), currency: "INR",
      contact: { name: str(booking.name), email: str(booking.email), phone: str(booking.phone) },
      partySummary: party,
      travellers: [{ name: str(booking.name), type: "Lead guest", details: [{ label: "Phone", value: str(booking.phone) }, { label: "Email", value: str(booking.email) }].filter((item) => item.value) }],
      sections: [{ title: "Activity", items: [
        { label: "Guests", value: party }, { label: "Time slot", value: str(booking.timeSlot) },
        { label: "Duration", value: str(activity.duration) }, { label: "Price per guest", value: booking.unitPrice ? `₹${Number(booking.unitPrice).toLocaleString("en-IN")}` : "" },
        { label: "Notes", value: str(booking.notes) },
      ].filter((item) => item.value) }],
      journeys: [],
    });
  }

  if (kind === "hotel") {
    const or = [{ customer: userId }, ...(phones.length ? [{ phone: { $in: phones } }] : [])];
    const booking = await (await tenantModel(HotelReservation)).findOne({ trackingNumber: reference, $or: or })
      .populate({ path: "hotel", model: "Hotel", select: "images" }).lean<Json>();
    if (!booking) return null;
    const hotel = (booking.hotel ?? {}) as Json;
    const nights = booking.checkIn && booking.checkOut ? Math.max(1, Math.round((new Date(String(booking.checkOut)).getTime() - new Date(String(booking.checkIn)).getTime()) / 86_400_000)) : 0;
    return serialize({
      kind, reference: str(booking.trackingNumber), title: str(booking.hotelName) || "Hotel stay", subtitle: str(booking.destination),
      image: Array.isArray(hotel.images) ? str(hotel.images[0]) : "", link: hotel._id ? `/hotels/${hotel._id}` : "",
      status: str(booking.status), paymentStatus: str(booking.paymentStatus), bookedOn: booking.createdAt,
      startDate: booking.checkIn || null, endDate: booking.checkOut || null, amount: Number(booking.amount || booking.price || 0), currency: "INR",
      contact: { name: str(booking.customerName), email: "", phone: str(booking.phone) },
      partySummary: plural(Number(booking.guests || 1), "guest"),
      travellers: [{ name: str(booking.customerName), type: "Lead guest", details: [{ label: "Phone", value: str(booking.phone) }].filter((item) => item.value) }],
      sections: [{ title: "Stay", items: [
        { label: "Nights", value: nights ? String(nights) : "" }, { label: "Rooms", value: str(booking.rooms) }, { label: "Guests", value: str(booking.guests) },
        { label: "Room type", value: str(booking.roomType) }, { label: "Meal plan", value: str(booking.mealPlan) },
        { label: "Confirmation number", value: str(booking.confirmationNumber) },
        { label: "Add-ons", value: Array.isArray(booking.selectedAddons) ? (booking.selectedAddons as unknown[]).map(str).filter(Boolean).join(", ") : "" },
      ].filter((item) => item.value) }],
      journeys: [],
    });
  }

  // Flights: the reference is the transactionId of any leg in the booking group.
  if (!local && !email) return null;
  const Flights = await tenantModel(FlightBooking);
  const owner = { paymentStatus: { $nin: ["pending", "razorpay_created", "failed"] }, $or: [...(local ? [{ "contactInfo.Mobile": { $in: [local, digits] } }] : []), ...(email ? [{ "contactInfo.Email": email }] : [])] };
  const first = await Flights.findOne({ ...owner, transactionId: Number(reference) }).lean<Json>();
  if (!first) return null;
  const legs = first.groupId ? await Flights.find({ ...owner, groupId: first.groupId }).sort({ groupOrder: 1 }).lean<Json[]>() : [first];
  const ticket = buildFlightTicket(legs as never, { multiCity: Boolean(first.groupId) });
  const route = ticket.journeys.map((journey) => `${journey.fromCity || journey.from} → ${journey.toCity || journey.to}`).join(" · ");
  return serialize({
    kind, reference: str(first.transactionId), title: route || "Flight booking", subtitle: [...new Set(ticket.journeys.map((journey) => journey.segments[0]?.airline).filter(Boolean))].join(", "),
    image: ticket.journeys[0]?.segments[0]?.airlineCode ? airlineLogoUrl(ticket.journeys[0].segments[0].airlineCode) : "", link: first.supplierTui ? `/flights/booking-status?transactionId=${first.transactionId}&tui=${encodeURIComponent(str(first.supplierTui))}` : "",
    status: flightStatus(first.status, ticket.status), paymentStatus: flightPayment(first.paymentStatus), bookedOn: first.createdAt,
    startDate: ticket.journeys[0]?.departure || null, endDate: ticket.journeys.length > 1 ? ticket.journeys[ticket.journeys.length - 1].arrival : null,
    amount: legs.reduce((sum, leg) => sum + Number(leg.amount || 0), 0), currency: str(first.currency) || "INR",
    contact: { name: ticket.contact.name, email: ticket.contact.email, phone: ticket.contact.mobile },
    partySummary: plural(ticket.passengers.length, "traveller"),
    travellers: ticket.passengers.map((passenger) => ({ name: passenger.name, type: passenger.type, details: [
      { label: "Date of birth", value: passenger.dob ? passenger.dob.slice(0, 10) : "" },
      { label: "Ticket", value: passenger.tickets.join(", ") },
      { label: "Baggage", value: passenger.baggage },
      { label: "Add-ons", value: passenger.extras.join(", ") },
    ].filter((item) => item.value) })),
    sections: [{ title: "Fare", items: [
      { label: "Airline fare", value: `₹${ticket.fare.airline.toLocaleString("en-IN")}` },
      ...ticket.fare.addonLines.map((line) => ({ label: line.label, value: `₹${line.amount.toLocaleString("en-IN")}` })),
    ] }],
    journeys: ticket.journeys.map((journey) => ({ label: journey.label, from: journey.from, to: journey.to, fromCity: journey.fromCity, toCity: journey.toCity, departure: journey.departure, arrival: journey.arrival, stops: journey.stops,
      segments: journey.segments.map((segment) => ({ airline: segment.airline, airlineCode: segment.airlineCode, flightNo: segment.flightNo, from: segment.from, to: segment.to, departure: segment.departure, arrival: segment.arrival, duration: segment.duration, cabin: segment.cabin, pnr: segment.pnr, departureTerminal: segment.departureTerminal, arrivalTerminal: segment.arrivalTerminal })) })),
  });
}


/** A flight booking (any leg) the signed-in traveller owns, matched like My Bookings (contact mobile, or email for phone-less accounts). */
export async function findTravelerFlightBooking(userId: string, transactionId: number) {
  const scope = await travelerScope(userId);
  if (!scope || !transactionId || (!scope.local && !scope.email)) return null;
  const { digits, local, email } = scope;
  return await (await tenantModel(FlightBooking)).findOne({
    transactionId,
    $or: [...(local ? [{ "contactInfo.Mobile": { $in: [local, digits] } }] : []), ...(email ? [{ "contactInfo.Email": email }] : [])],
  }).lean<Json & { _id: unknown; transactionId: number; supplierTui: string }>();
}

import { tenantModel } from "@/lib/tenant-db";
import { serialize } from "@/lib/utils";
import { buildFlightTicket } from "@/lib/flight-ticket";
import "@/models";
import ActivityBooking from "@/models/ActivityBooking";
import Booking from "@/models/Booking";
import FlightBooking from "@/models/FlightBooking";
import HotelReservation from "@/models/HotelReservation";
import User from "@/models/User";

type Json = Record<string, unknown>;

/**
 * Every booking of one traveller for "My bookings". Bookings that were made
 * before signing in are matched by the account's OTP-verified phone number
 * (and by email only for accounts without a phone).
 */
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
      .populate({ path: "trip", model: "Trip", select: "title destination images slug startDate endDate durationDays transports", populate: { path: "transports.vehicle_id", model: "Vehicle", select: "name vehicleType image passengerCapacity vehicles" } })
      .lean<Json[]>(),
    Activities.find({ $or: [{ traveler: userId }, ...(phones.length ? [{ phone: { $in: phones } }] : []), ...(email ? [{ email }] : [])] }).sort({ activityDate: -1 })
      .populate({ path: "activity", model: "Activity", select: "title images destination duration" }).lean<Json[]>(),
    Hotels.find({ $or: [{ customer: userId }, ...(phones.length ? [{ phone: { $in: phones } }] : [])] }).sort({ checkIn: -1 })
      .select("trackingNumber confirmationNumber hotelName destination checkIn checkOut rooms guests roomType mealPlan amount price status paymentStatus createdAt").lean<Json[]>(),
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
      transactionId: first.transactionId, tui: first.supplierTui, status: ticket.status, paymentStatus: first.paymentStatus,
      amount: ordered.reduce((sum, leg) => sum + Number(leg.amount || 0), 0), currency: first.currency || "INR", bookedOn: first.createdAt,
      travellers: ticket.passengers.length,
      journeys: ticket.journeys.map((journey) => ({ label: journey.label, from: journey.from, to: journey.to, fromCity: journey.fromCity, toCity: journey.toCity, departure: journey.departure, arrival: journey.arrival, stops: journey.stops, airline: journey.segments[0]?.airline || "", flightNo: journey.segments.map((segment) => segment.flightNo).join(" + "), pnr: [...new Set(journey.segments.map((segment) => segment.pnr).filter(Boolean))].join(", ") })),
    };
  });

  // Transport is part of a holiday package (the package's vehicles), not a separate booking.
  const transports = packages.flatMap((booking) => {
    const trip = booking.trip as Json | null;
    const vehicles = Array.isArray(trip?.transports) ? (trip!.transports as Json[]).map((item) => item.vehicle_id as Json | null).filter(Boolean) as Json[] : [];
    return vehicles.map((vehicle) => ({
      bookingNumber: booking.bookingNumber, status: booking.status, packageTitle: trip?.title, packageSlug: trip?.slug, destination: trip?.destination,
      startDate: booking.travelStartDate || trip?.startDate, endDate: booking.travelEndDate || trip?.endDate,
      vehicle: { name: vehicle.name, type: vehicle.vehicleType, image: vehicle.image, capacity: vehicle.passengerCapacity, units: Array.isArray(vehicle.vehicles) ? (vehicle.vehicles as Json[]).map((unit) => [unit.numberOfVehicles, unit.name || unit.type].filter(Boolean).join(" × ")).filter(Boolean) : [] },
    }));
  });

  return serialize({ packages, flights, hotels, activities, transports });
}

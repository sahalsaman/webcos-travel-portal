import { tenantModel } from "@/lib/tenant-db";
import { bookingTravelerId } from "@/lib/booking-traveler";
import { releaseExpiredSeatHolds, seatHoldExpiry } from "@/lib/seat-holds";
import { randomBytes } from "crypto";
import { connectDB } from "@/lib/db";
import { ok, fail, handleError, currentUser } from "@/lib/api";
import { bookingSchema } from "@/lib/validations";
import { packagePrice } from "@/lib/commission";
import { shortId } from "@/lib/utils";
import {
  createOrder,
  paymentConfig,
} from "@/lib/razorpay";
import "@/models";
import Trip from "@/models/Trip";
import Hotel from "@/models/Hotel";
import PartnerTrip from "@/models/PartnerTrip";
import Booking from "@/models/Booking";
import Payment from "@/models/Payment";
import { getSettings } from "@/models/Settings";
import { isCustomDateTripCategory } from "@/lib/constants";
import { notifyAdminsAndEmployees } from "@/lib/notifications";
import { getBusiness } from "@/lib/business";
import { isFixedDepartureBookingClosed, syncFixedDepartureStatus } from "@/lib/fixed-departure-status";
import { sendBookingWhatsApp } from "@/lib/wabis";
import { evaluateCompliance } from "@/lib/package-compliance";
import { packageExtras } from "@/lib/package-extras";
import { addonActivities, includedActivities, maxRooms, minRooms, packageAdultPrice, stayDays, stayPricing, type AddonActivity, type PackageStayDay } from "@/lib/package-pricing";
import Activity from "@/models/Activity";

/** Activity fields the package price needs (season prices and child rules). */
const ACTIVITY_PRICE_FIELDS = "title images shortDescription basePrice childPrice freeChildren freeInfants infantPrice seasonalPrices";
import { queueEmail, sendPackageBookingEmail } from "@/lib/booking-emails";
import { heldFlightGroup, linkFlightsToPackage, PackageFlightError } from "@/lib/package-flight";
import Lead from "@/models/Lead";

export async function POST(request: Request) {
  try {
    const user = await currentUser();
    const body = bookingSchema.parse(await request.json());
    const gateway = await paymentConfig();
    if (body.bookingMode !== "offline" && !gateway.configured) return fail("Online payments are not configured. Please choose offline booking.", 503);
    await connectDB();
    const business = await getBusiness();

    const trip = await (await tenantModel(Trip)).findById(body.tripId);
    if (!trip) {
      return fail("This package is not available for booking", 404);
    }
    await syncFixedDepartureStatus(trip);
    if (trip.status === "completed") return fail("This fixed departure has completed and is no longer available", 404);
    if (isFixedDepartureBookingClosed(trip)) return fail("Bookings are closed because this fixed departure has started", 409);
    if (trip.status !== "active") return fail("This package is not available for booking", 404);
    const compliance = evaluateCompliance(trip, body);
    if (compliance.error) return fail(compliance.error, 422);
    // Package + flights: one payment, so flights need the online gateway.
    if (body.flight && (compliance.enquiry || body.bookingMode === "offline")) return fail("Flights can be added only to an online-paid booking", 422);
    const customDate = trip.holidayPackage ?? isCustomDateTripCategory(trip.category);
    // Seats of abandoned online checkouts come back before availability is checked.
    if (await releaseExpiredSeatHolds(business._id)) trip.availableSeats = Number((await (await tenantModel(Trip)).findById(trip._id).select("availableSeats").lean<{ availableSeats?: number }>())?.availableSeats ?? trip.availableSeats);
    if (!customDate && trip.availableSeats < body.seats) {
      return fail(`Only ${trip.availableSeats} seat(s) left`, 409);
    }

    // Resolve partner commission for white-label bookings.
    let commission = 0;
    let partnerId: string | null = null;
    let partnerTripId: string | null = null;
    if (body.partnerSlug) {
      const pt = await (await tenantModel(PartnerTrip)).findOne({
        partnerSlug: body.partnerSlug,
        tripSlug: trip.slug,
      });
      if (pt) {
        commission = pt.commission;
        partnerId = String(pt.partner);
        partnerTripId = String(pt._id);
      }
    }

    const startKey = (body.travelStartDate || new Date(trip.startDate).toISOString()).slice(0, 10);
    const settings = await getSettings();
    // The package's own price for its season on the travel date, per traveller (child rules apply).
    const breakdown = packagePrice({
      adultPrice: packageAdultPrice(trip as never, startKey),
      commission,
      policy: trip.childPolicy,
      pax: body.travelerDetails,
      seats: body.seats,
      config: {
        platformFeePercent: settings.platformFeePercent,
        platformFeeFlat: settings.platformFeeFlat,
      },
    });
    const packageOnly = breakdown.travelerPays;
    // Visa/permit fees apply only to travellers without the document — and those
    // bookings are enquiries (no online payment); the amount is the agency's estimate.
    const visaFee = compliance.missing.visa ? Number(trip.visaFee || 0) : 0;
    const permitFee = compliance.missing.permit ? Number(trip.permitFee || 0) : 0;
    const complianceFee = visaFee * compliance.missing.visa + permitFee * compliance.missing.permit;
    breakdown.travelerPays += complianceFee;
    breakdown.adminReceives += complianceFee;
    // Hotels (per room per night), included and add-on activities (per traveller), all by season,
    // are priced from the package, its hotels and its activities — never from the browser.
    const ActivityModel = await tenantModel(Activity);
    const priced = await (await tenantModel(Trip)).findById(trip._id).select("itinerary.day itinerary.title itinerary.hotels itinerary.activity addons addonActivities")
      .populate({ path: "itinerary.hotels.hotel_id", model: await tenantModel(Hotel), select: "name rooms", strictPopulate: false })
      .populate({ path: "itinerary.activity.activity_id", model: ActivityModel, select: ACTIVITY_PRICE_FIELDS, strictPopulate: false })
      .populate({ path: "addonActivities.activity_id", model: ActivityModel, select: ACTIVITY_PRICE_FIELDS, strictPopulate: false })
      .lean<{ itinerary?: PackageStayDay[]; addonActivities?: AddonActivity[] }>();
    const itinerary = priced?.itinerary ?? [];
    const stayPax = { adults: body.travelerDetails.adults, childrenWithBed: body.travelerDetails.childrenWithBed, childrenWithoutBed: body.travelerDetails.childrenWithoutBed, infants: body.travelerDetails.infants };
    let stay: ReturnType<typeof stayPricing> | null = null;
    if (stayDays(itinerary).length) {
      const rooms = body.rooms ?? minRooms(itinerary, body.hotelChoices, stayPax, startKey);
      if (rooms > maxRooms(stayPax)) return fail("Each room needs at least one adult", 422);
      stay = stayPricing(itinerary, body.hotelChoices, rooms, stayPax, startKey);
      if (stay.error) return fail(stay.error, 422);
      breakdown.travelerPays += stay.amount;
      breakdown.adminReceives += stay.amount;
    }
    const activityCharges = [...includedActivities(itinerary, stayPax, startKey).map((item) => ({ ...item, included: true })), ...addonActivities(priced?.addonActivities, body.addonActivityIds, stayPax, startKey).map((item) => ({ ...item, included: false }))];
    const activityAmount = activityCharges.reduce((sum, item) => sum + item.amount, 0);
    breakdown.travelerPays += activityAmount;
    breakdown.adminReceives += activityAmount;
    const extras = packageExtras((priced ?? {}) as never, { ...body, hotelChoices: [] }, { ...body.travelerDetails, rooms: stay?.rooms ?? body.rooms }, { skipHotels: true });
    breakdown.travelerPays += extras.amount;
    breakdown.adminReceives += extras.amount;

    const bookingNumber = shortId("VOI-");
    const confirmationToken = randomBytes(24).toString("hex");
    const travelerDetails = {
      ...body.travelerDetails,
      email: body.travelerDetails.email.toLowerCase(),
      travellers: body.travelerDetails.travellers || body.seats,
    };
    const travelStartDate = body.travelStartDate ? new Date(`${body.travelStartDate}T00:00:00.000Z`) : new Date(trip.startDate);
    const configuredDays = Math.max(1, Number(trip.durationDays) || trip.itinerary?.length || Math.round((new Date(trip.endDate).getTime() - new Date(trip.startDate).getTime()) / 86_400_000) + 1);
    const configuredDuration = (configuredDays - 1) * 86_400_000;
    const travelEndDate = new Date(travelStartDate.getTime() + configuredDuration);

    const travelerId = await bookingTravelerId(user, travelerDetails, business._id);

    if (compliance.enquiry) {
      return ok(await createEnquiry({ extras, stay, activityCharges, business, trip, body, bookingNumber, travelerId, travelerDetails, travelStartDate, travelEndDate, breakdown, visaFee, permitFee, complianceFee, activityAmount, compliance, partnerId, partnerTripId }));
    }

    let heldFlights: Awaited<ReturnType<typeof heldFlightGroup>> | null = null;
    if (body.flight) {
      try { heldFlights = await heldFlightGroup(business._id, body.flight.transactionId, body.flight.tui); }
      catch (flightError) { if (flightError instanceof PackageFlightError) return fail(flightError.message, 409); throw flightError; }
    }

    let inventoryReserved = false;
    if (!customDate) {
      const inventory = await (await tenantModel(Trip)).updateOne(
        { _id: trip._id, availableSeats: { $gte: body.seats } },
        { $inc: { availableSeats: -body.seats } },
      );
      if (inventory.modifiedCount !== 1) {
        const current = await (await tenantModel(Trip)).findById(trip._id).select("availableSeats").lean();
        return fail(`Only ${Number(current?.availableSeats || 0)} seat(s) left`, 409);
      }
      inventoryReserved = true;
    }

    let booking;
    try {
      booking = await (await tenantModel(Booking)).create({
        businessId: business._id,
        bookingNumber,
        trip: trip._id,
        traveler: travelerId,
        partner: partnerId,
        partnerTrip: partnerTripId,
        travelerDetails,
        travelCompliance: compliance.travelCompliance,
        visaFee,
        permitFee,
        complianceFee,
        activityAmount,
        seats: body.seats,
        travelStartDate,
        travelEndDate,
        basePrice: breakdown.basePrice,
        commission: breakdown.commission,
        platformFee: breakdown.platformFee,
        sellingPrice: breakdown.sellingPrice,
        totalAmount: breakdown.travelerPays,
        packageAmount: packageOnly,
        priceLines: breakdown.priceLines,
        partnerEarnings: breakdown.partnerEarns,
        adminEarnings: breakdown.adminReceives,
        status: "pending",
        paymentStatus: "created",
        inventoryReserved,
      });
    } catch (error) {
      if (inventoryReserved) {
        await (await tenantModel(Trip)).updateOne(
          { _id: trip._id },
          { $inc: { availableSeats: body.seats } },
        );
      }
      throw error;
    }

    // Driver write: a long-running dev server's cached schema may predate these fields.
    await (await tenantModel(Booking)).collection.updateOne({ _id: booking._id, businessId: business._id }, { $set: {
      travellerCompliance: compliance.travellerCompliance ?? null,
      wantsFlight: Boolean(body.wantsFlight || heldFlights),
      flightAmount: heldFlights?.amount ?? 0,
      flightTransactionIds: heldFlights?.transactionIds ?? [],
      flightStatus: heldFlights ? "held" : "",
      hotelSelections: extras.hotels,
      activityCharges,
      rooms: stay?.rooms ?? body.rooms ?? 0,
      stayNights: stay?.nights ?? [],
      stayAmount: stay?.amount ?? 0,
      addons: extras.addons,
      extrasAmount: extras.amount,
      // Online checkouts hold their seats for a limited time (lib/seat-holds.ts).
      ...(body.bookingMode === "offline" || !inventoryReserved ? {} : { holdExpiresAt: seatHoldExpiry() }),
    } });

    await notifyAdminsAndEmployees({
      type: "booking",
      title: "New booking received",
      message: `${bookingNumber} · ${trip.title} · ${travelerDetails.name} · ${body.seats} traveler(s)`,
      meta: { bookingId: String(booking._id), bookingNumber, href: "/lms/bookings" },
    }, "lms");
    await sendBookingWhatsApp({ phone: travelerDetails.phone, travelerName: travelerDetails.name, bookingNumber, tripTitle: trip.destination || trip.title, bookingStatus: booking.status, travelStartDate });

    // Offline bookings are stored immediately and remain unpaid until an admin
    // records an advance or full payment.
    if (body.bookingMode === "offline") {
      const payment = await (await tenantModel(Payment)).create({ businessId: business._id, booking: booking._id, amount: breakdown.travelerPays, status: "created", notes: { offline: true, confirmationToken } });
      booking.payment = payment._id;
      await booking.save();
      // Online checkouts get their email once the payment is confirmed (payments/verify, webhook).
      const receivedEmail = { ...booking.toObject(), confirmationToken };
      queueEmail(() => sendPackageBookingEmail("received", receivedEmail, trip.title || trip.destination || "your trip", business));
      return ok({ bookingId: String(booking._id), bookingNumber, amount: breakdown.travelerPays, confirmationToken, offline: true });
    }

    // Online booking: create the Razorpay order (or use demo mode locally).
    if (gateway.configured) {
      try {
        // One order for the package and any held flights (flight amount = stored NetAmount).
        const payable = breakdown.travelerPays + (heldFlights?.amount ?? 0);
        const order = await createOrder(payable, bookingNumber);
        if (order?.id) {
          if (heldFlights) await linkFlightsToPackage(business._id, heldFlights.members, booking._id, order.id);
          const payment = await (await tenantModel(Payment)).create({
            businessId: business._id,
            booking: booking._id,
            razorpayOrderId: order.id,
            amount: payable,
            status: "created",
            notes: { confirmationToken },
          });
          booking.payment = payment._id;
          await booking.save();

          return ok({
            bookingId: String(booking._id),
            bookingNumber,
            amount: payable,
            packageAmount: breakdown.travelerPays,
            flightAmount: heldFlights?.amount ?? 0,
            razorpayOrderId: order.id,
            keyId: gateway.keyId,
            confirmationToken,
            mock: false,
          });
        }
      } catch (gatewayError) {
        console.error("[booking] Payment order creation failed", gatewayError);
        return fail("Payment provider is unavailable. Please contact the agency with your booking reference: " + bookingNumber, 502);
      }
    }

    return fail("Unable to create payment order", 502);
  } catch (err) {
    return handleError(err);
  }
}

/**
 * Visa / permit missing for at least one traveller: save the booking as an
 * enquiry (no seats held, no payment) with every traveller's documents, open a
 * website lead and tell the agency to contact the customer.
 */
async function createEnquiry(input: {
  extras: ReturnType<typeof packageExtras>;
  business: Awaited<ReturnType<typeof getBusiness>>;
  trip: { _id: unknown; title?: string; destination?: string };
  body: ReturnType<typeof bookingSchema.parse>;
  bookingNumber: string; travelerId: string;
  stay: ReturnType<typeof stayPricing> | null;
  activityCharges: unknown[];
  travelerDetails: { name: string; email: string; phone: string; travellers: number } & Record<string, unknown>;
  travelStartDate: Date; travelEndDate: Date;
  breakdown: ReturnType<typeof packagePrice>;
  visaFee: number; permitFee: number; complianceFee: number; activityAmount: number;
  compliance: Extract<ReturnType<typeof evaluateCompliance>, { error: null }>;
  partnerId: string | null; partnerTripId: string | null;
}) {
  const { business, trip, body, bookingNumber, travelerDetails, breakdown, compliance } = input;
  const Bookings = await tenantModel(Booking);
  const booking = await Bookings.create({
    businessId: business._id, bookingNumber, trip: trip._id, traveler: input.travelerId, partner: input.partnerId, partnerTrip: input.partnerTripId,
    travelerDetails, travelCompliance: compliance.travelCompliance, visaFee: input.visaFee, permitFee: input.permitFee, complianceFee: input.complianceFee,
    activityAmount: input.activityAmount, seats: body.seats, travelStartDate: input.travelStartDate, travelEndDate: input.travelEndDate,
    basePrice: breakdown.basePrice, commission: breakdown.commission, platformFee: breakdown.platformFee, sellingPrice: breakdown.sellingPrice,
    totalAmount: breakdown.travelerPays, packageAmount: breakdown.priceLines.reduce((sum, line) => sum + line.amount, 0), priceLines: breakdown.priceLines, partnerEarnings: breakdown.partnerEarns, adminEarnings: breakdown.adminReceives,
    status: "pending", paymentStatus: "created", inventoryReserved: false,
  });
  // Driver write so "enquired" and the per-traveller answers survive an older cached schema.
  await Bookings.collection.updateOne({ _id: booking._id, businessId: business._id }, { $set: { status: "enquired", activityCharges: input.activityCharges, rooms: input.stay?.rooms ?? 0, stayNights: input.stay?.nights ?? [], stayAmount: input.stay?.amount ?? 0, hotelSelections: input.extras.hotels, addons: input.extras.addons, extrasAmount: input.extras.amount, travellerCompliance: compliance.travellerCompliance ?? null, wantsFlight: Boolean(body.wantsFlight), flightStatus: "" } });

  const who = (compliance.travellerCompliance ?? []).filter((traveller) => traveller.visa?.hasDocument === false || traveller.permit?.hasDocument === false).map((traveller) => (traveller.name ? `${traveller.label} (${traveller.name})` : traveller.label));
  const needs = [compliance.missing.visa ? `visa for ${compliance.missing.visa}` : "", compliance.missing.permit ? `permit for ${compliance.missing.permit}` : ""].filter(Boolean).join(" and ");
  try {
    await (await tenantModel(Lead)).create({
      businessId: business._id, leadNumber: shortId("LD-"), customerName: travelerDetails.name, email: travelerDetails.email, phone: travelerDetails.phone,
      destination: trip.destination || trip.title || "", travelDate: input.travelStartDate, travelers: body.seats, budget: breakdown.travelerPays,
      source: "Website", status: "new",
      notes: `Package enquiry ${bookingNumber} (${trip.title ?? "package"}): ${needs} traveller(s) need assistance${who.length ? ` — ${who.join(", ")}` : ""}. Documents are attached to the booking.${body.wantsFlight ? " Customer also wants flights." : ""}`,
    });
  } catch (leadError) { console.error("[booking] enquiry lead failed", leadError); }

  await notifyAdminsAndEmployees({
    type: "booking",
    title: "New visa / permit enquiry",
    message: `${bookingNumber} · ${trip.title ?? "Package"} · ${travelerDetails.name} · ${needs} traveller(s) need assistance${body.wantsFlight ? " · wants flights" : ""}`,
    meta: { bookingId: String(booking._id), bookingNumber, href: "/lms/bookings" },
  }, "lms");
  queueEmail(() => sendPackageBookingEmail("enquiry", { bookingNumber, status: "enquired", seats: body.seats, totalAmount: breakdown.travelerPays, travelStartDate: input.travelStartDate, travelEndDate: input.travelEndDate, travelerDetails, priceLines: breakdown.priceLines }, trip.title || trip.destination || "your trip", business));
  return { enquiry: true, bookingId: String(booking._id), bookingNumber };
}

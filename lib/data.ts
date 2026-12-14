import { tenantModel } from "@/lib/tenant-db";
import { connectDB } from "@/lib/db";
import { serialize } from "@/lib/utils";
import "@/models"; // ensure all schemas are registered
import Trip from "@/models/Trip";
import Hotel from "@/models/Hotel";
import { activeSeasonPrice, type SeasonalPrice } from "@/lib/seasonal-price";
import { packageAdultPrice, packageFromPrice } from "@/lib/package-pricing";
import Vehicle from "@/models/Vehicle";
import Destination from "@/models/Destination";
import OfferCard from "@/models/OfferCard";
import Partner from "@/models/Partner";
import PartnerTrip from "@/models/PartnerTrip";
import Review from "@/models/Review";
import User from "@/models/User";
import Booking from "@/models/Booking";
import Activity from "@/models/Activity";
import ActivityType from "@/models/ActivityType";
import { syncFixedDepartureStatuses } from "@/lib/fixed-departure-status";

import type { TripDTO, PartnerDTO, ReviewDTO, DestinationDTO, OfferCardDTO, ActivityDTO, ActivityTypeDTO } from "@/types";

/** Run a DB query, returning `fallback` if the DB is unreachable/unconfigured. */
async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    await connectDB();
    return await fn();
  } catch (err) {
    console.error("[data] query failed:", (err as Error).message);
    return fallback;
  }
}

export function isIndiaCountry(code?: string) {
  return (code ?? "IN").toUpperCase() === "IN";
}

/**
 * Public price of a package: basePrice = what one adult pays in a twin-sharing room
 * (package season price + default hotels + included activities, by season);
 * packagePrice = the package's own season price (the booking box adds the rest).
 * Reference date: a fixed departure's start date, otherwise today.
 */
/** Activities show today's season price (the booking card re-prices by the chosen date). */
function applySeasonalActivityPrice(activity: ActivityDTO): ActivityDTO {
  const season = activeSeasonPrice(activity.seasonalPrices);
  return season ? { ...activity, basePrice: season.displayPrice, childPrice: Number(season.childPrice ?? activity.childPrice ?? 0) } : activity;
}

function applySeasonalTripPrice(trip: TripDTO): TripDTO {
  const date = (trip.holidayPackage === false && trip.startDate ? new Date(trip.startDate) : new Date()).toISOString().slice(0, 10);
  const own = packageAdultPrice(trip as never, date);
  return { ...trip, basePrice: packageFromPrice(trip as never, date, own), packagePrice: own };
}

export async function getActivityTypes() {
  return safe(async () => serialize(await (await tenantModel(ActivityType)).find({ status: "active" }).sort({ sortOrder: 1, featured: -1, name: 1 }).lean()) as ActivityTypeDTO[], []);
}

export async function getActivities(filters: { q?: string; type?: string; seasonal?: boolean; bestSelling?: boolean; limit?: number } = {}) {
  return safe(async () => {
    // Activities with direct booking off are only used inside packages (older ones without the field are shown).
    const query: Record<string, unknown> = { status: "active", directBooking: { $ne: false } };
    if (filters.q) query.$text = { $search: filters.q };
    if (filters.type) {
      const type = await (await tenantModel(ActivityType)).findOne({ slug: filters.type }).select("_id").lean();
      if (type) query.type = type._id;
    }
    if (filters.seasonal) query.seasonal = true;
    if (filters.bestSelling) query.bestSelling = true;
    const items = await (await tenantModel(Activity)).find(query).sort({ featured: -1, bestSelling: -1, createdAt: -1 }).limit(filters.limit ?? 60).populate({ path: "type", model: "ActivityType", select: "name slug" }).lean();
    return (serialize(items) as ActivityDTO[]).map(applySeasonalActivityPrice);
  }, [] as ActivityDTO[]);
}

export async function getActivityBySlug(slug: string) {
  return safe(async () => {
    const activity = await (await tenantModel(Activity)).findOne({ slug, status: "active", directBooking: { $ne: false } }).populate({ path: "type", model: "ActivityType", select: "name slug" }).lean();
    return activity ? applySeasonalActivityPrice(serialize(activity) as ActivityDTO) : null;
  }, null as ActivityDTO | null);
}

const getCachedDestinations = (async (countryCode: string) => {
  return safe(async () => {
    const query: Record<string, unknown> = { status: "active" };
    if (!isIndiaCountry(countryCode)) query.countryCode = { $ne: "IN" };

    const items = await (await tenantModel(Destination)).find(query)
      .sort({ popular: -1, featured: -1, title: 1 })
      .lean();

    if (items.length > 0) return serialize(items) as DestinationDTO[];

    const tripMatch: Record<string, unknown> = { status: { $in: ["active", "started", "soldout"] } };
    if (!isIndiaCountry(countryCode)) tripMatch.country = { $ne: "India" };

    const fromTrips = await (await tenantModel(Trip)).aggregate([
      { $match: tripMatch },
      {
        $group: {
          _id: "$destination",
          basePrice: { $min: "$basePrice" },
          image: { $first: { $arrayElemAt: ["$images", 0] } },
          country: { $first: { $ifNull: ["$country", "India"] } },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    return fromTrips.map((d) => ({
      _id: String(d._id),
      title: String(d._id),
      description: "",
      images: d.image ? [d.image] : [],
      basePrice: Number(d.basePrice) || 0,
      status: "active",
      featured: false,
      tags: [],
      popular: false,
      country: d.country || "India",
      countryCode: d.country === "India" ? "IN" : "INTL",
      createdAt: new Date().toISOString(),
    })) as DestinationDTO[];
  }, [] as DestinationDTO[]);
});

export async function getDestinations(countryCode?: string) {
  return getCachedDestinations(countryCode?.toUpperCase() || "IN");
}

export async function getHomeDestinations(countryCode?: string) {
  const items = await getDestinations(countryCode);

  return {
    domestic: isIndiaCountry(countryCode)
      ? items.filter((d) => d.countryCode.toUpperCase() === "IN")
      : [],
    international: items.filter((d) => d.countryCode.toUpperCase() !== "IN"),
  };
}

export async function getDestinationLanding(slug: string) {
  return safe(async () => {
    const destinationTitle = slug.replaceAll("-", " ");
    const destinationRecord = await (await tenantModel(Destination)).findOne({
      status: "active",
      title: new RegExp(`^${destinationTitle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    }).lean();
    const destinationName = destinationRecord?.title || slug.replaceAll("-", " ");
    await syncFixedDepartureStatuses();
    const trips = await (await tenantModel(Trip)).find({ status: { $in: ["active", "started", "soldout"] }, destination: new RegExp(`^${destinationName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") })
      .sort({ featured: -1, rating: -1, createdAt: -1 })
      .lean();
    if (!destinationRecord && trips.length === 0) return null;
    const destination = destinationRecord
      ? serialize(destinationRecord) as DestinationDTO
      : { _id: destinationName, title: trips[0].destination, description: `Explore curated ${trips[0].destination} holiday packages and trips.`, images: trips[0].images, basePrice: Math.min(...trips.map((trip) => trip.basePrice)), status: "active" as const, featured: false, tags: [], popular: false, country: trips[0].country, countryCode: trips[0].country === "India" ? "IN" : "INTL", createdAt: new Date().toISOString() };
    return { destination, trips: serialize(trips) as TripDTO[] };
  }, null as { destination: DestinationDTO; trips: TripDTO[] } | null);
}

export async function getOfferCards(countryCode?: string, limit = 4) {
  return safe(async () => {
    const query: Record<string, unknown> = { status: "active" };
    if (!isIndiaCountry(countryCode)) query.countryCode = { $ne: "IN" };

    const items = await (await tenantModel(OfferCard)).find(query)
      .sort({ featured: -1, sortOrder: 1, createdAt: -1 })
      .limit(limit)
      .lean();

    return serialize(items) as OfferCardDTO[];
  }, [] as OfferCardDTO[]);
}

export interface TripFilters {
  q?: string;
  destination?: string;
  country?: string;
  category?: string;
  categories?: readonly string[];
  excludeCategories?: readonly string[];
  startDate?: string;
  endDate?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: "newest" | "price-asc" | "price-desc" | "rating";
  page?: number;
  pageSize?: number;
}

function buildTripQuery(filters: TripFilters, includeCategory = true) {
  const query: Record<string, unknown> = { status: { $in: ["active", "started", "soldout"] } };
  if (filters.destination) query.destination = new RegExp(filters.destination, "i");
  if (filters.country) query.country = new RegExp(`^${filters.country}$`, "i");
  if (filters.categories?.length) {
    const categories = filters.categories.flatMap((category) => category === "Strangers" ? ["Strangers", "Solo"] : [category]);
    query.category = { $in: categories };
  } else if (filters.excludeCategories?.length) {
    const categories = filters.excludeCategories.flatMap((category) => category === "Strangers" ? ["Strangers", "Solo"] : [category]);
    query.category = { $nin: categories };
  }
  if (includeCategory && filters.category) {
    query.category = filters.category === "Group Trip"
      ? { $in: ["Group Trip", "Group"] }
      : filters.category === "Strangers"
        ? { $in: ["Strangers", "Solo"] }
        : filters.category;
  }
  if (filters.q) query.$text = { $search: filters.q };
  if (filters.startDate || filters.endDate) {
    const rangeStart = filters.startDate ? new Date(`${filters.startDate}T00:00:00.000Z`) : undefined;
    const rangeEnd = filters.endDate ? new Date(`${filters.endDate}T23:59:59.999Z`) : rangeStart;
    if (rangeStart && rangeEnd && !Number.isNaN(rangeStart.getTime()) && !Number.isNaN(rangeEnd.getTime())) {
      query.startDate = { $lte: rangeEnd };
      query.endDate = { $gte: rangeStart };
    }
  }
  if (filters.minPrice != null || filters.maxPrice != null) {
    query.basePrice = {
      ...(filters.minPrice != null ? { $gte: filters.minPrice } : {}),
      ...(filters.maxPrice != null ? { $lte: filters.maxPrice } : {}),
    };
  }
  return query;
}

export async function getTripCategoryCounts(filters: TripFilters = {}) {
  return safe(async () => {
    await syncFixedDepartureStatuses();
    const rows = await (await tenantModel(Trip)).aggregate<{ _id: string; count: number }>([
      { $match: buildTripQuery(filters, false) },
      { $group: { _id: "$category", count: { $sum: 1 } } },
    ]);
    const counts: Record<string, number> = {};
    for (const row of rows) {
      const category = row._id === "Group" ? "Group Trip" : row._id;
      counts[category] = (counts[category] ?? 0) + row.count;
    }
    return counts;
  }, {} as Record<string, number>);
}

export async function getTrips(filters: TripFilters = {}) {
  const {
    q,
    destination,
    country,
    category,
    categories,
    excludeCategories,
    startDate,
    endDate,
    minPrice,
    maxPrice,
    sort = "newest",
    page = 1,
    pageSize = 9,
  } = filters;

  return safe(
    async () => {
      await syncFixedDepartureStatuses();
      const query = buildTripQuery({ q, destination, country, category, categories, excludeCategories, startDate, endDate, minPrice, maxPrice });

      const sortMap: Record<string, Record<string, 1 | -1>> = {
        newest: { createdAt: -1 },
        "price-asc": { basePrice: 1 },
        "price-desc": { basePrice: -1 },
        rating: { rating: -1 },
      };

      const [items, total] = await Promise.all([
        withPackagePricing((await tenantModel(Trip)).find(query), await packagePricingModels())
          .sort(sortMap[sort])
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        (await tenantModel(Trip)).countDocuments(query),
      ]);

      return {
        items: (serialize(items) as TripDTO[]).map(applySeasonalTripPrice),
        total,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      };
    },
    { items: [], total: 0, page, pageSize, totalPages: 1 },
  );
}

const getCachedFeaturedTrips = (async (limit: number) => {
  return safe(async () => {
    await syncFixedDepartureStatuses();
    const publicStatuses = { $in: ["active", "started", "soldout"] };
    const items = await withPackagePricing((await tenantModel(Trip)).find({ status: publicStatuses, featured: true }), await packagePricingModels())
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();
    // Fall back to newest active trips if nothing is flagged featured.
    if (items.length === 0) {
      const recent = await withPackagePricing((await tenantModel(Trip)).find({ status: publicStatuses }), await packagePricingModels())
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();
      return (serialize(recent) as TripDTO[]).map(applySeasonalTripPrice);
    }
    return (serialize(items) as TripDTO[]).map(applySeasonalTripPrice);
  }, [] as TripDTO[]);
});

export async function getFeaturedTrips(limit = 6) {
  return getCachedFeaturedTrips(limit);
}

export async function getTripsByCategory(category: string, limit = 4) {
  return safe(async () => {
    await syncFixedDepartureStatuses();
    const items = await withPackagePricing((await tenantModel(Trip)).find({ status: { $in: ["active", "started", "soldout"] }, category }), await packagePricingModels())
      .sort({ startDate: 1 })
      .limit(limit)
      .lean();
    return (serialize(items) as TripDTO[]).map(applySeasonalTripPrice);
  }, [] as TripDTO[]);
}

/** Hotels explicitly enabled by a tenant for the public hotel catalogue. */
export async function getDirectBookingHotels() {
  return safe(async () => {
    const items = await (await tenantModel(Hotel))
      .find({ directHotelBooking: true, status: { $ne: "inactive" } })
      .populate("supplier", "companyName city country")
      .sort({ createdAt: -1 })
      .lean();
    return serialize(items).map((hotel: Record<string, unknown>) => ({ ...hotel, rooms: Array.isArray(hotel.rooms) ? hotel.rooms.map((room: Record<string, unknown>) => {
      const season = activeSeasonPrice(room.seasonalPrices as SeasonalPrice[] | undefined);
      return season ? { ...room, price: season.displayPrice, agentPrice: season.agentPrice ?? room.agentPrice, activeSeason: season.name } : room;
    }) : [] }));
  }, []);
}

/** Hotel fields a package page needs: details, and room categories for per-room pricing (no agent prices). */
const PACKAGE_HOTEL_FIELDS = "name image images description facilities propertyHighlights city state country googleMapsUrl rooms._id rooms.name rooms.category rooms.price rooms.capacity rooms.sleeps rooms.freeChildren rooms.seasonalPrices rooms.amenities rooms.description rooms.bedType rooms.viewType";
/** Activity fields a package needs: card details, season prices and child rules (agent prices are stripped by the storefront). */
const PACKAGE_ACTIVITY_FIELDS = "title slug images shortDescription destination duration highlights meetingPoint basePrice childPrice freeChildren freeInfants infantPrice seasonalPrices";
/** Vehicle fields shown in a package's day-wise itinerary. */
const PACKAGE_VEHICLE_FIELDS = "name image description facilities amenities vehicleType passengerCapacity";
/** Hotels (rooms + season rates) and activities of a package, for its full price. */
async function packagePricingModels() {
  const [hotel, activity] = await Promise.all([tenantModel(Hotel), tenantModel(Activity)]);
  return { hotel, activity };
}
/** Adds the populates (synchronously — a Mongoose query must not be awaited before it is complete). */
function withPackagePricing<Q>(query: Q, models: Awaited<ReturnType<typeof packagePricingModels>>): Q {
  type Populatable = { populate: (options: Record<string, unknown>) => Populatable };
  return (query as unknown as Populatable)
    .populate({ path: "itinerary.hotels.hotel_id", model: models.hotel, select: PACKAGE_HOTEL_FIELDS, strictPopulate: false })
    .populate({ path: "itinerary.activity.activity_id", model: models.activity, select: PACKAGE_ACTIVITY_FIELDS, strictPopulate: false })
    .populate({ path: "addonActivities.activity_id", model: models.activity, select: PACKAGE_ACTIVITY_FIELDS, strictPopulate: false }) as unknown as Q;
}

export async function getTripBySlug(slug: string) {
  return safe(async () => {
    await syncFixedDepartureStatuses();
    const [TripModel, HotelModel, VehicleModel] = await Promise.all([tenantModel(Trip), tenantModel(Hotel), tenantModel(Vehicle)]);
    const trip = await withPackagePricing(TripModel.findOne({ slug, status: { $in: ["active", "started", "soldout"] } }), await packagePricingModels())
      .populate({ path: "itinerary.transports.vehicle_id", model: VehicleModel, select: PACKAGE_VEHICLE_FIELDS, strictPopulate: false })
      .lean();
    if (!trip) return null;
    // The public package page shows day-level information only. Exact timings
    // are private operational details and are released through the authorized
    // post-payment booking confirmation link instead.
    const publicTrip = serialize(trip) as TripDTO;
    publicTrip.itinerary = publicTrip.itinerary.map((day) => {
      const publicDay = { ...day };
      delete publicDay.schedule;
      return publicDay;
    });
    return applySeasonalTripPrice(publicTrip);
  }, null);
}

export async function getRelatedTrips(tripId: string, destination: string, limit = 3) {
  return safe(async () => {
    await syncFixedDepartureStatuses();
    const items = await (await tenantModel(Trip)).find({
      _id: { $ne: tripId },
      status: { $in: ["active", "started", "soldout"] },
      destination: new RegExp(`^${destination.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i"),
    })
      .limit(limit)
      .lean();
    return serialize(items) as TripDTO[];
  }, [] as TripDTO[]);
}

export async function getReviewsForTrip(tripId: string) {
  return safe(async () => {
    const reviews = await (await tenantModel(Review)).find({ trip: tripId, status: "published" })
      .populate({ path: "user", model: "User", select: "name image" })
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();
    return serialize(reviews) as ReviewDTO[];
  }, [] as ReviewDTO[]);
}

export async function getPartnerBySlug(slug: string) {
  return safe(async () => {
    const partner = await (await tenantModel(Partner)).findOne({ slug, status: "approved" })
      .populate({ path: "user", model: "User", select: "name image" })
      .lean();
    return partner ? (serialize(partner) as PartnerDTO) : null;
  }, null);
}

/** Resolve a white-label listing for /p/<partnerSlug>/<tripSlug>. */
export async function getWhiteLabelTrip(partnerSlug: string, tripSlug: string) {
  return safe(async () => {
    const pt = await (await tenantModel(PartnerTrip)).findOne({
      partnerSlug,
      tripSlug,
      active: true,
    })
      .populate({ path: "trip", model: "Trip", match: { status: { $in: ["active", "started", "soldout"] } }, populate: await (async () => { const models = await packagePricingModels(); return [
        { path: "itinerary.hotels.hotel_id", model: models.hotel, select: PACKAGE_HOTEL_FIELDS, strictPopulate: false },
        { path: "itinerary.activity.activity_id", model: models.activity, select: PACKAGE_ACTIVITY_FIELDS, strictPopulate: false },
        { path: "addonActivities.activity_id", model: models.activity, select: PACKAGE_ACTIVITY_FIELDS, strictPopulate: false },
        { path: "itinerary.transports.vehicle_id", model: await tenantModel(Vehicle), select: PACKAGE_VEHICLE_FIELDS, strictPopulate: false },
      ]; })() })
      .populate({
        path: "partner",
        model: "Partner",
        populate: { path: "user", model: "User", select: "name image" },
      })
      .lean<{ trip: unknown; partner: unknown; commission: number; sellingPrice: number; active: boolean }>();

    if (!pt || !pt.partner || !pt.trip) return null;
    const link = serialize(pt) as unknown as { _id: string; trip: TripDTO; partner: PartnerDTO; commission: number; sellingPrice: number; active: boolean };
    // Today's season: the partner sells the package's own price + commission; hotels and activities are added at cost.
    const trip = applySeasonalTripPrice(link.trip);
    const commission = Number(link.commission) || 0;
    return { ...link, trip, sellingPrice: Number(trip.packagePrice ?? link.trip.basePrice) + commission, fromPrice: trip.basePrice + commission };
  }, null);
}

/** Partner storefront for /p/<partnerSlug>, listing selected trips. */
export async function getPartnerStorefront(partnerSlug: string) {
  return safe(async () => {
    const partner = await (await tenantModel(Partner)).findOne({ slug: partnerSlug, status: "approved" })
      .populate({ path: "user", model: "User", select: "name image" })
      .lean();
    if (!partner) return null;

    const links = await (await tenantModel(PartnerTrip)).find({
      partner: partner._id,
      partnerSlug,
      active: true,
    })
      .sort({ createdAt: -1 })
      .populate({ path: "trip", model: "Trip", match: { status: { $in: ["active", "started", "soldout"] } }, populate: { path: "itinerary.hotels.hotel_id", model: await tenantModel(Hotel), select: PACKAGE_HOTEL_FIELDS, strictPopulate: false } })
      .lean();

    return {
      partner: serialize(partner) as PartnerDTO,
      links: (serialize(links) as Array<{
        _id: string;
        tripSlug: string;
        commission: number;
        sellingPrice: number;
        active: boolean;
        clicks: number;
        bookings: number;
        trip: TripDTO | null;
      }>).filter((link) => Boolean(link.trip)),
    };
  }, null);
}

/** Fire-and-forget click counter for white-label links. */
export async function trackPartnerTripClick(partnerSlug: string, tripSlug: string) {
  try {
    await connectDB();
    await (await tenantModel(PartnerTrip)).updateOne(
      { partnerSlug, tripSlug },
      { $inc: { clicks: 1 } },
    );
  } catch {
    /* non-critical */
  }
}

export async function getHomeStats() {
  return safe(
    async () => {
      await syncFixedDepartureStatuses();
      const [trips, partners, bookings, travelers] = await Promise.all([
        (await tenantModel(Trip)).countDocuments({ status: "active" }),
        (await tenantModel(Partner)).countDocuments({ status: "approved" }),
        (await tenantModel(Booking)).countDocuments({ status: { $in: ["confirmed", "completed"] } }),
        (await tenantModel(User)).countDocuments({ role: "tenant_traveler" }),
      ]);
      return { trips, partners, bookings, travelers };
    },
    { trips: 0, partners: 0, bookings: 0, travelers: 0 },
  );
}

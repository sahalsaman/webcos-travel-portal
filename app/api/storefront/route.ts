import { z } from "zod";
import { travelerProfileStatus, updateTravelerProfile } from "@/lib/guest-traveler";
import * as data from "@/lib/data";
import * as dashboard from "@/lib/dashboard";
import { findTravelerFlightBooking, getTravelerAllBookings, getTravelerBookingDetail } from "@/lib/traveler-bookings";
import { cancelFlightGroup, loadAfterSales } from "@/lib/flight-after-sales-service";
import { getAuthorizedBookingConfirmation } from "@/lib/booking-confirmation";
import { requireApiRole, handleError, ok, fail } from "@/lib/api";
import { tenantModel } from "@/lib/tenant-db";
import { getSettings } from "@/models/Settings";
import Quotation from "@/models/Quotation";
import Trip from "@/models/Trip";
import User from "@/models/User";
import Destination from "@/models/Destination";
import Partner from "@/models/Partner";
import PartnerTrip from "@/models/PartnerTrip";
import { getBusiness } from "@/lib/business";
import { syncFixedDepartureStatuses } from "@/lib/fixed-departure-status";
import { readPublicCache, storefrontCacheKey, writePublicCache } from "@/lib/redis";

const text = z.string().max(250);
const limit = z.number().int().min(1).max(100).optional();
const filters = z.object({ q: text.optional(), destination: text.optional(), country: text.optional(), category: text.optional(), categories: z.array(text).max(20).optional(), excludeCategories: z.array(text).max(20).optional(), startDate: text.optional(), endDate: text.optional(), minPrice: z.number().nonnegative().optional(), maxPrice: z.number().nonnegative().optional(), sort: z.enum(["newest", "price-asc", "price-desc", "rating"]).optional(), page: z.number().int().min(1).max(10000).optional(), pageSize: limit }).optional();
const operations = {
  getActivityTypes: () => data.getActivityTypes(),
  getActivities: (args: unknown[]) => data.getActivities(z.tuple([z.object({ q: text.optional(), type: text.optional(), seasonal: z.boolean().optional(), bestSelling: z.boolean().optional(), limit }).optional()]).parse([args[0]])[0]),
  getActivityBySlug: (args: unknown[]) => data.getActivityBySlug(text.parse(args[0])),
  getDestinations: (args: unknown[]) => data.getDestinations(text.optional().parse(args[0])),
  getHomeDestinations: (args: unknown[]) => data.getHomeDestinations(text.optional().parse(args[0])),
  getDestinationLanding: (args: unknown[]) => data.getDestinationLanding(text.parse(args[0])),
  getOfferCards: (args: unknown[]) => data.getOfferCards(text.optional().parse(args[0]), limit.parse(args[1])),
  getTrips: (args: unknown[]) => data.getTrips(filters.parse(args[0])),
  getTripCategoryCounts: (args: unknown[]) => data.getTripCategoryCounts(filters.parse(args[0])),
  getFeaturedTrips: (args: unknown[]) => data.getFeaturedTrips(limit.parse(args[0])),
  getTripsByCategory: (args: unknown[]) => data.getTripsByCategory(text.parse(args[0]), limit.parse(args[1])),
  getDirectBookingHotels: () => data.getDirectBookingHotels(),
  getTripBySlug: (args: unknown[]) => data.getTripBySlug(text.parse(args[0])),
  getRelatedTrips: (args: unknown[]) => data.getRelatedTrips(text.parse(args[0]), text.parse(args[1]), limit.parse(args[2])),
  getReviewsForTrip: (args: unknown[]) => data.getReviewsForTrip(text.parse(args[0])),
  getPartnerBySlug: (args: unknown[]) => data.getPartnerBySlug(text.parse(args[0])),
  getWhiteLabelTrip: (args: unknown[]) => data.getWhiteLabelTrip(text.parse(args[0]), text.parse(args[1])),
  getPartnerStorefront: (args: unknown[]) => data.getPartnerStorefront(text.parse(args[0])),
  trackPartnerTripClick: async (args: unknown[]) => { await data.trackPartnerTripClick(text.parse(args[0]), text.parse(args[1])); return null; },
  getHomeStats: () => data.getHomeStats(),
  getAuthorizedBookingConfirmation: (args: unknown[]) => getAuthorizedBookingConfirmation(text.parse(args[0]), text.optional().parse(args[1])),
  getQuotation: async (args: unknown[]) => (await tenantModel(Quotation)).findOne({ shareToken: z.string().min(16).max(200).parse(args[0]) }).lean(),
  getSitemapRecords: async () => {
    const [trips, destinations, partnerTrips, approvedPartners] = await Promise.all([
      (await tenantModel(Trip)).find({ status: "active" }).select("slug images updatedAt").lean(),
      (await tenantModel(Destination)).find({ status: "active" }).select("title images updatedAt").lean(),
      (await tenantModel(PartnerTrip)).find({ active: true }).select("partnerSlug tripSlug updatedAt").lean(),
      (await tenantModel(Partner)).find({ status: "approved" }).select("slug updatedAt").lean(),
    ]); return { trips, destinations, partnerTrips, approvedPartners };
  },
};
const partnerOperations = { getPartnerStats: dashboard.getPartnerStats, getPartnerEarningsChart: dashboard.getPartnerEarningsChart, getPartnerLinks: dashboard.getPartnerLinks, getPartnerBookings: dashboard.getPartnerBookings, getPartnerCommissions: dashboard.getPartnerCommissions, getResellableTrips: dashboard.getResellableTrips };
const cachedPublicOperations = new Set([
  "getActivityTypes", "getActivities", "getActivityBySlug", "getDestinations", "getHomeDestinations",
  "getDestinationLanding", "getOfferCards", "getTrips", "getTripCategoryCounts", "getFeaturedTrips",
  "getTripsByCategory", "getDirectBookingHotels", "getTripBySlug", "getRelatedTrips",
  "getReviewsForTrip", "getPartnerBySlug", "getWhiteLabelTrip", "getPartnerStorefront",
  "getHomeStats", "getSitemapRecords",
]);
const packageOperations = new Set([
  "getDestinations", "getHomeDestinations", "getDestinationLanding", "getTrips", "getTripCategoryCounts", "getFeaturedTrips",
  "getTripsByCategory", "getTripBySlug", "getRelatedTrips", "getWhiteLabelTrip",
  "getPartnerStorefront", "getHomeStats", "getSitemapRecords",
]);
const datePricedOperations = new Set([...packageOperations, "getDirectBookingHotels"]);

function agencyDateKey() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/**
 * Agent (B2B) prices are the agency's trade rates, and a package's cost breakdown
 * (own costs & margin, hotel cost per night) shows its margin: never part of a
 * public storefront response.
 */
const privatePricingKeys = new Set(["agentPrice", "priceBreakdown", "cost"]);
function withoutPrivatePricing<T>(value: T): T {
  if (Array.isArray(value)) return value.map(withoutPrivatePricing) as T;
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => !privatePricingKeys.has(key)).map(([key, item]) => [key, withoutPrivatePricing(item)])) as T;
}

export async function POST(request: Request) {
  try {
    const { operation, args } = z.object({ operation: z.string(), args: z.array(z.unknown()).max(4).default([]).transform(values => values.map(value => value === null ? undefined : value)) }).parse(await request.json());
    if (Object.hasOwn(operations, operation)) {
      if (!cachedPublicOperations.has(operation)) return ok(withoutPrivatePricing(await operations[operation as keyof typeof operations](args)));

      // Resolve the business before reading cache so suspended or unknown
      // agencies never receive a previously cached storefront response.
      const business = await getBusiness();
      if (packageOperations.has(operation)) await syncFixedDepartureStatuses();
      const cacheArgs = datePricedOperations.has(operation) ? [...args, { packageDate: agencyDateKey() }] : args;
      const cacheKey = storefrontCacheKey(business.slug, operation, cacheArgs);
      const cached = await readPublicCache<unknown>(cacheKey);
      if (cached.hit) return ok(cached.value);

      const response = withoutPrivatePricing(await operations[operation as keyof typeof operations](args));
      await writePublicCache(cacheKey, response);
      return ok(response);
    }
    if (operation === "getFlightAfterSales" || operation === "cancelFlightBooking") {
      // Cancel / reissue for the signed-in traveller's own flight booking only.
      const user = await requireApiRole(["tenant_traveler"]);
      const transactionId = z.coerce.number().int().positive().parse(args[0]);
      const booking = await findTravelerFlightBooking(user.id, transactionId);
      if (!booking) return fail("Booking not found", 404);
      try {
        if (operation === "getFlightAfterSales") return ok((await loadAfterSales(booking as never)).options);
        const me = await (await tenantModel(User)).findById(user.id).select("name").lean<{ name?: string }>();
        const remarks = z.string().trim().max(200).optional().parse(args[1]) || "Cancelled by traveller";
        return ok({ results: await cancelFlightGroup(booking as never, { by: "traveller", name: me?.name || "Traveller", userId: user.id }, remarks) });
      } catch (error) {
        return fail(error instanceof Error ? error.message : "The airline system did not respond", 502);
      }
    }
    if (operation === "getTravelerContact") {
      // The signed-in traveller's own contact details, to prefill booking forms.
      const user = await requireApiRole(["tenant_traveler"]);
      const me = await (await tenantModel(User)).findById(user.id).select("name email phone").lean<{ name?: string; email?: string; phone?: string }>();
      if (!me) return fail("Traveller not found", 404);
      // Phone-only accounts get a generated placeholder email; never offer that as a contact address.
      const email = me.email && !/@phone\./i.test(me.email) ? me.email : "";
      const name = me.name && me.name !== "Pending traveler" ? me.name : "";
      return ok({ name, email, phone: me.phone ?? "" });
    }
    if (operation === "getTravelerProfileStatus") {
      // Accounts made by phone sign-up or guest checkout have no real name/email yet.
      const user = await requireApiRole(["tenant_traveler"]);
      const status = await travelerProfileStatus(user.id);
      return status ? ok(status) : fail("Traveller not found", 404);
    }
    if (operation === "updateTravelerProfile") {
      const user = await requireApiRole(["tenant_traveler"]);
      const input = z.object({ name: z.string().trim().min(2, "Enter your full name").max(80), email: z.string().trim().email("Enter a valid email").max(120) }).parse(args[0] ?? {});
      try { await updateTravelerProfile(user.id, input); } catch (error) { return fail(error instanceof Error ? error.message : "Could not save", 409); }
      return ok({ saved: true });
    }
    if (operation === "getTravelerAllBookings") {
      const user = await requireApiRole(["tenant_traveler"]);
      return ok(await getTravelerAllBookings(user.id));
    }
    if (operation === "getTravelerBookingDetail") {
      const user = await requireApiRole(["tenant_traveler"]);
      const kind = z.enum(["package", "flight", "hotel", "activity"]).parse(args[0]);
      const reference = z.string().trim().min(1).max(80).parse(String(args[1] ?? ""));
      const detail = await getTravelerBookingDetail(user.id, kind, reference);
      return detail ? ok(detail) : fail("Booking not found", 404);
    }
    if (operation === "getTravelerBookings" || operation === "getTravelerWishlist") {
      const user = await requireApiRole(["tenant_traveler"]);
      return ok(await dashboard[operation](user.id));
    }
    if (operation === "getPartnerByUser" || operation === "getSettings" || Object.hasOwn(partnerOperations, operation)) {
      const user = await requireApiRole(["tenant_partner"]);
      const partner = await dashboard.getPartnerByUser(user.id);
      if (!partner) return fail("Partner not found", 404);
      if (operation === "getPartnerByUser") return ok(partner);
      if (operation === "getSettings") return ok(await getSettings());
      return ok(await partnerOperations[operation as keyof typeof partnerOperations](String(partner._id)));
    }
    return fail("Unknown storefront operation", 404);
  } catch (e) { return handleError(e); }
}

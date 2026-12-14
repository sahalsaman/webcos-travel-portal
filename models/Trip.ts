import { Schema, model, models, type InferSchemaType } from "mongoose";
import { dropStaleModel } from "@/lib/dev-models";
import { PRICE_BASES } from "@/lib/price-basis";
import { CLIMATE_OPTIONS, PACKAGE_SERVICES, PACKAGE_TYPES, TRIP_STATUSES, TRIP_CATEGORIES } from "@/lib/constants";

const ItinerarySchema = new Schema(
  {
    day: { type: Number, required: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    specials: { type: [String], default: [] },
    highlights: {
      type: [{ image: { type: String, default: "" }, _id: false }],
      default: [],
    },
    schedule: {
      type: [{ time: { type: String, required: true, trim: true }, title: { type: String, required: true, trim: true }, description: { type: String, default: "" }, _id: false }],
      default: [],
    },
    transports: {
      // An inventory vehicle, or a temporary transport described only in this package (title + description).
      type: [{ vehicle_id: { type: Schema.Types.ObjectId, ref: "Vehicle", default: null }, title: { type: String, default: "", trim: true }, description: { type: String, default: "" }, _id: false }],
      default: [],
    },
    hotels: {
      // A package may use a provisional property that is not part of the
      // tenant's reusable hotel inventory yet. Keep it with the package only.
      type: [{
        hotel_id: { type: Schema.Types.ObjectId, ref: "Hotel", default: null },
        name: { type: String, default: "", trim: true },
        description: { type: String, default: "" },
        image: { type: String, default: "" },
        temporary: { type: Boolean, default: false },
        // Several hotels per day = options. The default is included in the
        // package price; others cost extraPrice per priceBasis (see lib/price-basis).
        isDefault: { type: Boolean, default: false },
        // Room category of an inventory hotel and its cost per person for this night
        // (room rate ÷ 2, twin sharing). The default option's cost feeds the package price.
        room_id: { type: Schema.Types.ObjectId, default: null },
        roomName: { type: String, default: "", trim: true },
        cost: { type: Number, default: 0, min: 0 },
        // Per-room packages: the room rate per night for the agency's chosen room
        // (lib/package-hotels.ts), and the occupancy of a temporary hotel's room.
        roomRate: { type: Number, default: 0, min: 0 },
        capacity: { type: Number, default: 2, min: 1 },
        // Temporary hotel: most adults a room can take (0 = capacity) and the charge per night
        // for each adult above "capacity" (the people included in the room rate).
        maxAdults: { type: Number, default: 0, min: 0 },
        extraAdultPrice: { type: Number, default: 0, min: 0 },
        extraPrice: { type: Number, default: 0 },
        priceBasis: { type: String, enum: PRICE_BASES, default: "person" },
        _id: false,
      }],
      default: [],
    },
    meals: { type: [String], enum: ["breakfast", "lunch", "dinner"], default: [] },
    sightseeing: {
      type: [{ name: { type: String, required: true, trim: true }, description: { type: String, default: "" }, image: { type: String, default: "" }, _id: false }],
      default: [],
    },
    activity: {
      // activity_id = an existing inventory activity; price = its cost per person, added to the package price.
      type: [{ activity_id: { type: Schema.Types.ObjectId, ref: "Activity", default: null }, name: { type: String, required: true, trim: true }, description: { type: String, default: "" }, image: { type: String, default: "" }, price: { type: Number, default: 0, min: 0 }, _id: false }],
      default: [],
    },
  },
  { _id: false },
);

const TripSchema = new Schema(
  {
  businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    title: { type: String, required: true, trim: true },
    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      index: true,
    },
    destination: { type: String, required: true, trim: true, index: true },
    description: { type: String, default: "" },
    images: { type: [String], default: [] },
    itinerary: { type: [ItinerarySchema], default: [] },
    inclusions: { type: [String], default: [] },
    includedServices: { type: [String], enum: PACKAGE_SERVICES, default: [] },
    exclusions: { type: [String], default: [] },
    holidayPackage: { type: Boolean, default: true, index: true },
    supplierPackage: { type: Boolean, default: false, index: true },
    supplier: { type: Schema.Types.ObjectId, ref: "Supplier", default: null, index: true },
    basePrice: { type: Number, required: true, min: 0 },
    seasonalPrices: { type: [{ name: { type: String, required: true }, climate: { type: String, default: "" }, startDate: { type: String, default: "" }, endDate: { type: String, default: "" }, price: { type: Number, min: 0, required: true }, offerPrice: { type: Number, min: 0, default: 0 }, agentPrice: { type: Number, min: 0, default: 0 }, _id: false }], default: [] },
    fixedPrice: { type: Boolean, default: false },
    // Children and infants: how many travel free and what the others pay (lib/child-pricing.ts).
    // Empty prices = same as the adult price.
    childPolicy: {
      freeChildren: { type: Number, default: 0, min: 0 },
      freeInfants: { type: Number, default: 0, min: 0 },
      childWithBedPrice: { type: Number, default: null, min: 0 },
      childWithoutBedPrice: { type: Number, default: null, min: 0 },
      infantPrice: { type: Number, default: null, min: 0 },
      priceUnit: { type: String, enum: ["amount", "percent"], default: "amount" },
    },
    // "per_room": travellers pick the number of rooms and the hotel is charged
    // per room per night; hotelShare = the twin-sharing hotel cost per person
    // already inside the advertised adult price (set by the server on save).
    hotelPricing: { type: String, enum: ["per_person", "per_room"], default: "per_person" },
    hotelShare: { type: Number, default: 0, min: 0 },
    // How the adult price was built: agency's own costs & margin + included hotels + activities.
    priceBreakdown: {
      auto: { type: Boolean, default: false },
      ownCost: { type: Number, default: 0, min: 0 },
      hotelCost: { type: Number, default: 0, min: 0 },
      activityCost: { type: Number, default: 0, min: 0 },
    },
    durationDays: { type: Number, required: true, min: 1, default: 1 },
    durationNights: { type: Number, min: 0, default: null },
    totalSeats: { type: Number, default: 0, min: 0 },
    availableSeats: { type: Number, default: 0, min: 0 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    pickupLocation: { type: String, default: "" },
    // Google Maps link for the pickup point, and the airport flight travellers fly into (IATA).
    pickupMapUrl: { type: String, default: "" },
    // Optional extras the traveller can add while booking.
    addons: {
      type: [{ name: { type: String, required: true, trim: true }, image: { type: String, default: "" }, description: { type: String, default: "" }, price: { type: Number, min: 0, default: 0 }, priceBasis: { type: String, enum: PRICE_BASES, default: "person" } }],
      default: [],
    },
    pickupAirport: { type: String, default: "", uppercase: true, trim: true },
    // Optional activities the traveller can add while booking (season price + child rules of the activity, on trip day `day`).
    addonActivities: { type: [{ activity_id: { type: Schema.Types.ObjectId, ref: "Activity", required: true }, day: { type: Number, default: 1, min: 1 } }], default: [] },
    category: { type: String, enum: TRIP_CATEGORIES, default: "Holiday Package", index: true },
    packageType: { type: String, enum: PACKAGE_TYPES, default: "Standard", index: true },
    climate: { type: String, enum: ["", ...CLIMATE_OPTIONS], default: "" },
    status: { type: String, enum: TRIP_STATUSES, default: "draft", index: true },
    featured: { type: Boolean, default: false, index: true },
    tags: { type: [String], default: [] },
    rating: { type: Number, default: 0, min: 0, max: 5 },
    country: { type: String, default: "India" },
    visaRequired: { type: Boolean, default: false },
    visaNote: { type: String, default: "", trim: true },
    visaDocuments: { type: [String], default: [] },
    visaFee: { type: Number, default: 0, min: 0 },
    permitRequired: { type: Boolean, default: false },
    permitNote: { type: String, default: "", trim: true },
    permitDocuments: { type: [String], default: [] },
    permitFee: { type: Number, default: 0, min: 0 },
    reviewCount: { type: Number, default: 0 },
    numberOfBookings: { type: Number, default: 0 },
  },
  { timestamps: true },
);

// Full-text search across the fields used by the search bar.
TripSchema.index({ title: "text", destination: "text", description: "text", tags: "text" });
TripSchema.index({ status: 1, featured: -1, createdAt: -1 });
TripSchema.index({ status: 1, destination: 1, rating: -1, createdAt: -1 });
TripSchema.index({ status: 1, category: 1, startDate: 1 });
TripSchema.index({ status: 1, basePrice: 1 });

export type TripDoc = InferSchemaType<typeof TripSchema> & { _id: string };

dropStaleModel("Trip", TripSchema);
export default models.Trip || model("Trip", TripSchema);

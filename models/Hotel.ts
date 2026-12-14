import { Schema, model, models, type InferSchemaType } from "mongoose";
import { dropStaleModel } from "@/lib/dev-models";

const HotelSchema = new Schema({
  businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
  supplier: { type: Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
  name: { type: String, required: true, trim: true },
  image: { type: String, default: "" },
  images: { type: [String], default: [] },
  description: { type: String, default: "", trim: true },
  status: { type: String, enum: ["active", "inactive"], default: "active", index: true },
  propertyHighlights: { type: [String], default: [] },
  country: { type: String, default: "", trim: true, index: true },
  state: { type: String, default: "", trim: true },
  city: { type: String, default: "", trim: true, index: true },
  googleMapsUrl: { type: String, default: "", trim: true },
  latitude: { type: Number, default: null, min: -90, max: 90 },
  longitude: { type: Number, default: null, min: -180, max: 180 },
  directHotelBooking: { type: Boolean, default: false },
  additionalTax: { type: Boolean, default: false },
  taxLabel: { type: String, default: "GST", trim: true },
  taxPercentage: { type: Number, default: 0, min: 0, max: 100 },
  facilities: { type: [String], default: [] },
  rooms: [{
    name: { type: String, default: "", trim: true },
    description: { type: String, default: "", trim: true },
    category: { type: String, default: "", trim: true },
    roomType: { type: String, default: "", trim: true },
    bedType: { type: String, default: "", trim: true },
    viewType: { type: String, default: "", trim: true },
    // Maximum adults per room.
    capacity: { type: Number, default: 1 },
    // "Sleeps": people covered by the room rate (empty = capacity). Adults above it, up to capacity,
    // pay the season's extraAdultPrice per night (lib/hotel-occupancy.ts).
    sleeps: { type: Number, default: null, min: 1 },
    // Maximum children per room (empty = same as capacity); freeChildren = children covered by the room rate.
    maxChildren: { type: Number, default: null, min: 0 },
    numberOfRooms: { type: Number, default: 1 },
    availableRooms: { type: Number, default: 1, min: 0 },
    occupiedRooms: { type: Number, default: 0, min: 0 },
    reservedRooms: { type: Number, default: 0, min: 0 },
    maintenanceRooms: { type: Number, default: 0, min: 0 },
    price: { type: Number, required: true },
    seasonalPrices: { type: [{ name: { type: String, required: true }, startDate: { type: String, default: "" }, endDate: { type: String, default: "" }, mealPlan: { type: String, default: "", trim: true }, adultPrice: { type: Number, min: 0, default: null }, childPrice: { type: Number, min: 0, default: 0 }, extraAdultPrice: { type: Number, min: 0, default: 0 }, extraBedPrice: { type: Number, min: 0, default: 0 }, price: { type: Number, min: 0, required: true }, offerPrice: { type: Number, min: 0, default: 0 }, agentPrice: { type: Number, min: 0, default: 0 }, _id: false }], default: [] },
    // Children who stay free in each room (0/1/2). Other children pay the season's
    // childPrice per night; a guest beyond capacity needs an extra bed (extraBedPrice
    // per night, one per room). Infants always stay free. See lib/hotel-reservation.ts.
    freeChildren: { type: Number, default: 0, min: 0, max: 10 },
    agentPrice: { type: Number, default: 0, min: 0 },
    amenities: { type: [String], default: [] },
  }],
  additianalInclude:[
    {
      name: { type: String, default: "", trim: true },
      description: { type: String, default: "", trim: true },
      price: { type: Number, default: 0 },
    }
  ]
}, { timestamps: true });

HotelSchema.index({ supplier: 1, name: 1 });
export type HotelDoc = InferSchemaType<typeof HotelSchema> & { _id: string };
dropStaleModel("Hotel", HotelSchema);
export default models.Hotel || model("Hotel", HotelSchema);

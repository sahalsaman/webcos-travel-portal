import { Schema, model, models, type InferSchemaType } from "mongoose";
import { dropStaleModel } from "@/lib/dev-models";
import { ACTIVITY_STATUSES } from "@/lib/constants";

const ActivitySchema = new Schema({
  title: { type: String, required: true, trim: true },
  businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
  type: { type: Schema.Types.ObjectId, ref: "ActivityType", required: true, index: true },
  destination: { type: String, required: true, trim: true, index: true },
  country: { type: String, default: "India" },
  shortDescription: { type: String, default: "" },
  description: { type: String, default: "" },
  images: { type: [String], default: [] },
  basePrice: { type: Number, required: true, min: 0 },
  // Child price per child (0 = same as adult). freeChildren / freeInfants: 99 = all free.
  childPrice: { type: Number, default: 0, min: 0 },
  freeChildren: { type: Number, default: 0, min: 0 },
  freeInfants: { type: Number, default: 0, min: 0 },
  infantPrice: { type: Number, default: null, min: 0 },
  originalPrice: { type: Number, default: 0, min: 0 },
  // Seasonal prices (lib/seasonal-price.ts): price = adult, childPrice = child (0 = adult price).
  // basePrice / childPrice above mirror the Default season.
  seasonalPrices: { type: [{ name: { type: String, required: true }, startDate: { type: String, default: "" }, endDate: { type: String, default: "" }, price: { type: Number, min: 0, required: true }, offerPrice: { type: Number, min: 0, default: 0 }, childPrice: { type: Number, min: 0, default: 0 }, agentPrice: { type: Number, min: 0, default: 0 }, _id: false }], default: [] },
  duration: { type: String, default: "" },
  highlights: { type: [String], default: [] },
  inclusions: { type: [String], default: [] },
  exclusions: { type: [String], default: [] },
  importantInfo: { type: [String], default: [] },
  meetingPoint: { type: String, default: "" },
  seasonal: { type: Boolean, default: false, index: true },
  bestSelling: { type: Boolean, default: false, index: true },
  featured: { type: Boolean, default: false, index: true },
  status: { type: String, enum: ACTIVITY_STATUSES, default: "draft", index: true },
  // Shown on the website's Activities pages and bookable on its own. Off = only used inside packages.
  directBooking: { type: Boolean, default: true, index: true },
  rating: { type: Number, default: 0, min: 0, max: 5 },
  reviewCount: { type: Number, default: 0, min: 0 },
}, { timestamps: true });

ActivitySchema.index({ title: "text", destination: "text", shortDescription: "text", description: "text" });
export type ActivityDoc = InferSchemaType<typeof ActivitySchema> & { _id: string };
dropStaleModel("Activity", ActivitySchema);
export default models.Activity || model("Activity", ActivitySchema);

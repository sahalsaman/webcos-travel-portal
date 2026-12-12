import { Schema, model, models, type InferSchemaType } from "mongoose";
import { dropStaleModel } from "@/lib/dev-models";
import { HOTEL_RESERVATION_STATUSES } from "@/lib/constants";

const HotelReservationSchema = new Schema({
  businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
  paymentStatus: { type: String, enum: ["created", "paid", "failed", "refunded"], default: "created", index: true },
  payment: { type: Schema.Types.ObjectId, ref: "Payment", default: null },
  confirmationToken: { type: String, default: "" },
  lead: { type: Schema.Types.ObjectId, ref: "Lead", default: null, index: true },
  customer: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  hotel: { type: Schema.Types.ObjectId, ref: "Hotel", default: null, index: true },
  roomId: { type: Schema.Types.ObjectId, default: null, index: true },
  trackingNumber: { type: String, required: true, unique: true, index: true }, customerName: { type: String, required: true, trim: true, index: true }, phone: { type: String, required: true, trim: true }, email: { type: String, default: "", trim: true, lowercase: true }, hotelName: { type: String, required: true, trim: true, index: true }, destination: { type: String, required: true, trim: true }, confirmationNumber: { type: String, default: "", trim: true, index: true }, checkIn: { type: Date, required: true, index: true }, checkOut: { type: Date, required: true, index: true }, rooms: { type: Number, default: 1, min: 1 }, guests: { type: Number, default: 1, min: 1 }, adults: { type: Number, default: 0, min: 0 }, children: { type: Number, default: 0, min: 0 }, infants: { type: Number, default: 0, min: 0 }, priceLines: { type: [{ label: String, quantity: Number, unitPrice: Number, amount: Number, _id: false }], default: [] }, roomType: { type: String, default: "", trim: true }, mealPlan: { type: String, default: "", trim: true }, selectedAddons: { type: [{ name: { type: String, required: true, trim: true }, price: { type: Number, required: true, min: 0 }, _id: false }], default: [] }, amount: { type: Number, default: 0, min: 0 }, status: { type: String, enum: HOTEL_RESERVATION_STATUSES, default: "requested", index: true }, assignedTo: { type: String, default: "", trim: true }, notes: { type: String, default: "", trim: true },
}, { timestamps: true });
HotelReservationSchema.index({ hotel: 1, roomId: 1, checkIn: 1, checkOut: 1, status: 1 });
export type HotelReservationDoc = InferSchemaType<typeof HotelReservationSchema> & { _id: string };
dropStaleModel("HotelReservation", HotelReservationSchema);
export default models.HotelReservation || model("HotelReservation", HotelReservationSchema);

import { Schema, model, models, type InferSchemaType } from "mongoose";
import { dropStaleModel } from "@/lib/dev-models";

const FlightBookingSchema = new Schema({
  businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
  supplierTui: { type: String, required: true, index: true },
  transactionId: { type: Number, required: true, index: true },
  // Domestic multi-city is booked as several one-way itineraries paid together.
  groupId: { type: String, default: null, index: true },
  groupOrder: { type: Number, default: 0 },
  status: { type: String, default: "itinerary_created", index: true },
  paymentStatus: { type: String, default: "pending", index: true },
  razorpayOrderId: { type: String, index: true },
  razorpayPaymentId: { type: String, index: true },
  razorpaySignature: String,
  supplierPaymentResponse: { type: Schema.Types.Mixed },
  supplierStatusResponse: { type: Schema.Types.Mixed },
  supplierBookingResponse: { type: Schema.Types.Mixed },
  supplierPaymentError: String,
  contactInfo: { type: Schema.Types.Mixed, required: true },
  travellers: { type: [Schema.Types.Mixed], default: [] },
  itinerary: { type: Schema.Types.Mixed, required: true },
  supplierResponse: { type: Schema.Types.Mixed, required: true },
  amount: { type: Number, default: 0 },
  // Manual status corrections made by agency staff in LMS → Flight bookings.
  statusLog: { type: [{ at: Date, by: String, userId: String, field: String, from: String, to: String, _id: false }], default: [] },
  currency: { type: String, default: "INR" },
  // After-sales: Benzy cancellation state, and the link between a reissued
  // booking (refTransactionId = the original) and its original (reissuedToTransactionId).
  cancellation: { type: Schema.Types.Mixed, default: null },
  refTransactionId: { type: Number, default: null, index: true },
  reissuedToTransactionId: { type: Number, default: null },
  // Flights bought together with a package booking (one Razorpay order).
  packageBookingId: { type: Schema.Types.ObjectId, ref: "Booking", default: null, index: true },
}, { timestamps: true });
FlightBookingSchema.index({ businessId: 1, transactionId: 1 }, { unique: true });
export type FlightBookingDoc = InferSchemaType<typeof FlightBookingSchema> & { _id: string };
dropStaleModel("FlightBooking", FlightBookingSchema);
export default models.FlightBooking || model("FlightBooking", FlightBookingSchema);

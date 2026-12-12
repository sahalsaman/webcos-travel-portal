import { Schema, model, models, type InferSchemaType } from "mongoose";
import { dropStaleModel } from "@/lib/dev-models";

const VehicleSchema = new Schema({
  businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
  supplier: { type: Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
  name: { type: String, required: true, trim: true },
  vehicleType: { type: String, default: "", trim: true },
  numberOfVehicle: { type: Number, default: 1, trim: true },
  remark: { type: String, default: "", trim: true },
  vehicles: [{
    name: { type: String, default: "", trim: true },
    type: { type: String, default: "", trim: true },
    numberOfVehicles: { type: Number, default: 1, min: 1 },
    remark: { type: String, default: "", trim: true },
    _id: false,
  }],
  image: { type: String, default: "", trim: true },
  status: { type: String, enum: ["active", "inactive"], default: "active", index: true },
  country: { type: String, default: "", trim: true, index: true },
  state: { type: String, default: "", trim: true },
  city: { type: String, default: "", trim: true, index: true },
  description: { type: String, default: "", trim: true },
  facilities: { type: [String], default: [] },
  passengerCapacity: { type: Number, default: 1 },
  price: { type: Number, default: 0 },
  amenities: { type: [String], default: [] },
}, { timestamps: true });

VehicleSchema.index({ supplier: 1, name: 1 });
export type VehicleDoc = InferSchemaType<typeof VehicleSchema> & { _id: string };
dropStaleModel("Vehicle", VehicleSchema);
export default models.Vehicle || model("Vehicle", VehicleSchema);

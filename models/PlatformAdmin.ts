import { Schema, model, models } from "mongoose";
import { dropStaleModel } from "@/lib/dev-models";

const PlatformAdminSchema = new Schema({
  email: { type: String, required: true, unique: true },
  name: { type: String, default: "" },
  password: { type: String, required: true },
}, { timestamps: true });

dropStaleModel("PlatformAdmin", PlatformAdminSchema);
export default models.PlatformAdmin || model("PlatformAdmin", PlatformAdminSchema);

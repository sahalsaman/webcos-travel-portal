import { Schema, model, models, type InferSchemaType } from "mongoose";
import { dropStaleModel } from "@/lib/dev-models";
import { NOTIFICATION_TYPES } from "@/lib/constants";

const NotificationSchema = new Schema(
  {
  businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, enum: NOTIFICATION_TYPES, default: "system" },
    title: { type: String, required: true },
    message: { type: String, default: "" },
    channel: {
      type: String,
      enum: ["in-app", "email", "whatsapp"],
      default: "in-app",
    },
    read: { type: Boolean, default: false, index: true },
    meta: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

NotificationSchema.index({ user: 1, channel: 1, read: 1, createdAt: -1 });

export type NotificationDoc = InferSchemaType<typeof NotificationSchema> & {
  _id: string;
};

dropStaleModel("Notification", NotificationSchema);
export default models.Notification || model("Notification", NotificationSchema);

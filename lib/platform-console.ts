import mongoose from "mongoose";
import { configuredPlatformDatabase, connectDB } from "@/lib/db";
import { businessModel } from "@/lib/business";
import PlatformSupportTicket from "@/models/PlatformSupportTicket";
import PlatformSubscriptionInvoice from "@/models/PlatformSubscriptionInvoice";

export async function platformSupportTicketModel() {
  // Support tickets populate their owning Business. Register that model on the
  // platform connection before handing the ticket model to callers; otherwise
  // a cold request fails with Mongoose's MissingSchemaError during populate().
  const Business = await businessModel();
  const db = mongoose.connection.useDb(configuredPlatformDatabase(), { useCache: true });
  if (!db.models.Business) db.model("Business", Business.schema, Business.collection.name);
  return db.models.PlatformSupportTicket || db.model("PlatformSupportTicket", PlatformSupportTicket.schema);
}

export async function platformSubscriptionInvoiceModel() {
  await connectDB();
  const db = mongoose.connection.useDb(configuredPlatformDatabase(), { useCache: true });
  return db.models.PlatformSubscriptionInvoice || db.model("PlatformSubscriptionInvoice", PlatformSubscriptionInvoice.schema);
}

import mongoose from "mongoose";
import { z } from "zod";
import { getBusiness } from "@/lib/business";
import { configuredPlatformDatabase, connectDB } from "@/lib/db";
import { handleError, ok, requireApiRole } from "@/lib/api";

const domainConfigSchema = z.object({
  domain: z.string().trim().toLowerCase().regex(/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i, "Enter a valid domain, without https://"),
  cnameName: z.string().trim().toLowerCase().min(1).max(255),
  cnameValue: z.string().trim().toLowerCase().min(1).max(255),
});

export async function PATCH(request: Request) {
  try {
    // Domain records control a public tenant site and may only be changed by
    // the tenant owner, not by an employee with page-view access.
    await requireApiRole(["tenant"]);
    const config = domainConfigSchema.parse(await request.json());
    const business = await getBusiness();
    await connectDB();
    const db = mongoose.connection.useDb(configuredPlatformDatabase(), { useCache: true });
    await db.collection("businesses").updateOne(
      { _id: business._id },
      { $set: { domainConfig: { ...config, configuredAt: new Date() }, updatedAt: new Date() } },
    );
    return ok({ ...config, configuredAt: new Date().toISOString() });
  } catch (error) {
    return handleError(error);
  }
}

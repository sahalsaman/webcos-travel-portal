import { z } from "zod";
import mongoose from "mongoose";
import { CREDENTIOL_PLATFORM } from "@/lib/constants";
import { getBusiness, getBusinessCredentials } from "@/lib/business";
import { configuredPlatformDatabase, connectDB } from "@/lib/db";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";

const credentialSchema = z.object({
  platform: z.enum(CREDENTIOL_PLATFORM),
  name: z.string().trim().max(120).default(""),
  apikey: z.string().trim().max(500).default(""),
  secretKey: z.string().trim().max(500).default(""),
  url: z.string().trim().max(500).default(""),
  webhookSecret: z.string().trim().max(500).default(""),
  alertEmail: z.string().trim().email().optional().or(z.literal("")),
  senderEmail: z.string().trim().toLowerCase().email().optional().or(z.literal("")),
  merchantId: z.string().trim().max(100).default(""),
  browserKey: z.string().trim().max(500).default(""),
  signatureKey: z.string().trim().max(500).default(""),
  languageCode: z.string().trim().max(20).default("en"),
  templates: z.object({
    otp: z.string().trim().max(160).default(""),
    booking: z.string().trim().max(160).default(""),
    hotelBooking: z.string().trim().max(160).default(""),
    reminder: z.string().trim().max(160).default(""),
    experience: z.string().trim().max(160).default(""),
  }).default({ otp: "", booking: "", hotelBooking: "", reminder: "", experience: "" }),
});

function withoutSecrets({ apikey, secretKey, webhookSecret, signatureKey, ...credential }: Awaited<ReturnType<typeof getBusinessCredentials>>[number]) {
  return { ...credential, hasApiKey: Boolean(apikey), hasSecretKey: Boolean(secretKey), hasWebhookSecret: Boolean(webhookSecret), hasSignatureKey: Boolean(signatureKey) };
}

export async function GET() {
  try {
    await requireApiRole(["tenant"]);
    const business = await getBusiness();
    // Read the registry collection directly. This remains reliable during
    // development hot reloads where an older compiled Mongoose schema may
    // otherwise omit a newly introduced field.
    return ok({ credentials: (await getBusinessCredentials(business)).map(withoutSecrets) });
  } catch (error) {
    return handleError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await requireApiRole(["tenant"]);
    const { credentials } = z.object({ credentials: z.array(credentialSchema).max(10) }).parse(await request.json());
    const business = await getBusiness();
    const existing = await getBusinessCredentials(business);
    const merged = credentials.map((credential) => {
      const previous = existing.find((item) => item.platform === credential.platform);
      return {
        ...credential,
        apikey: credential.apikey || previous?.apikey || "",
        secretKey: credential.secretKey || previous?.secretKey || "",
        webhookSecret: credential.webhookSecret || previous?.webhookSecret || "",
        signatureKey: credential.signatureKey || previous?.signatureKey || "",
      };
    });
    const brevo = merged.find((credential) => credential.platform === "BREVO_EMAIL");
    if (brevo && (!brevo.apikey || !brevo.senderEmail)) throw fail("Brevo needs an API key and a verified sender email", 422);
    await connectDB();
    const db = mongoose.connection.useDb(configuredPlatformDatabase(), { useCache: true });
    const result = await db.collection("businesses").updateOne({ _id: business._id }, { $set: { credentials: merged, updatedAt: new Date() } });
    if (!result.matchedCount) throw new Error("Business not found");
    return ok({ credentials: merged.map(withoutSecrets) });
  } catch (error) {
    return handleError(error);
  }
}

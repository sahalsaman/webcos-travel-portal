import { connectDB } from "@/lib/db";
import { handleError, ok, requireApiRole } from "@/lib/api";
import { tenantModel } from "@/lib/tenant-db";
import { inventoryAssetSchema } from "@/lib/validations";
import "@/models";
import Hotel from "@/models/Hotel";
import Vehicle from "@/models/Vehicle";

const modelFor = (kind: "hotel" | "vehicle") => kind === "hotel" ? Hotel : Vehicle;
const normalizeImages = <T extends { image: string; images: string[] }>(asset: T) => {
  const images = [...new Set([...asset.images, asset.image].map((url) => url.trim()).filter(Boolean))];
  return { ...asset, images, image: images[0] ?? "" };
};

export async function GET(request: Request) { try { await requireApiRole(["tenant", "tenant_employee"]); await connectDB(); const kind = new URL(request.url).searchParams.get("kind"); if (kind === "hotel" || kind === "vehicle") { const items = await (await tenantModel(modelFor(kind))).find({}).populate("supplier", "companyName phone").sort({ name: 1 }).lean(); return ok(items.map((item) => ({ ...item, kind }))); } const [hotels, vehicles] = await Promise.all([tenantModel(Hotel), tenantModel(Vehicle)]); const [hotelItems, vehicleItems] = await Promise.all([hotels.find({}).populate("supplier", "companyName phone").lean(), vehicles.find({}).populate("supplier", "companyName phone").lean()]); return ok([...hotelItems.map((item) => ({ ...item, kind: "hotel" })), ...vehicleItems.map((item) => ({ ...item, kind: "vehicle" }))]); } catch (error) { return handleError(error); } }
export async function POST(request: Request) { try { await requireApiRole(["tenant", "tenant_employee"]); const data = inventoryAssetSchema.parse(await request.json()); await connectDB(); const { kind, ...asset } = data; const normalized = kind === "hotel" ? normalizeImages(asset) : asset; const Model = await tenantModel(modelFor(kind)); const item = await Model.create(normalized); if (kind === "hotel") await Model.collection.updateOne({ _id: item._id }, { $set: { images: normalized.images, image: normalized.image } }); return ok({ id: String(item._id) }, 201); } catch (error) { return handleError(error); } }

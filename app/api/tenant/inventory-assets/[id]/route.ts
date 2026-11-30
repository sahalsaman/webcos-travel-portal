import { connectDB } from "@/lib/db";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { tenantModel } from "@/lib/tenant-db";
import { inventoryAssetSchema } from "@/lib/validations";
import "@/models";
import Hotel from "@/models/Hotel";
import Vehicle from "@/models/Vehicle";
import HotelReservation from "@/models/HotelReservation";
import { collectCloudinaryUrls, removeUnusedCloudinaryImages } from "@/lib/cloudinary-media";
type Ctx = { params: Promise<{ id: string }> };
const modelFor = (kind: "hotel" | "vehicle") => kind === "hotel" ? Hotel : Vehicle;
const normalizeImages = <T extends { image: string; images: string[] }>(asset: T) => {
  const images = [...new Set([...asset.images, asset.image].map((url) => url.trim()).filter(Boolean))];
  return { ...asset, images, image: images[0] ?? "" };
};
export async function PATCH(request: Request, { params }: Ctx) { try { await requireApiRole(["tenant", "tenant_employee"]); const data = inventoryAssetSchema.parse(await request.json()); const { id } = await params; await connectDB(); const { kind, ...asset } = data; const normalized = kind === "hotel" ? normalizeImages(asset) : asset; const Model = await tenantModel(modelFor(kind)); const previous = await Model.findById(id).lean(); const item = await Model.findByIdAndUpdate(id, normalized, { new: true, runValidators: true }).lean(); if (item && kind === "hotel") await Model.collection.updateOne({ _id: item._id }, { $set: { images: normalized.images, image: normalized.image } }); if (previous && item) await removeUnusedCloudinaryImages(collectCloudinaryUrls(previous)); return item ? ok({ ...item, kind }) : fail("Inventory item not found", 404); } catch (error) { return handleError(error); } }
export async function DELETE(request: Request, { params }: Ctx) { try { await requireApiRole(["tenant", "tenant_employee"]); const kind = new URL(request.url).searchParams.get("kind"); if (kind !== "hotel" && kind !== "vehicle") return fail("Inventory kind is required", 400); const { id } = await params; await connectDB(); if (kind === "hotel" && await (await tenantModel(HotelReservation)).exists({ hotel: id })) return fail("This hotel cannot be deleted because it has reservations.", 409); const item = await (await tenantModel(modelFor(kind))).findByIdAndDelete(id); if (item) await removeUnusedCloudinaryImages(collectCloudinaryUrls(item)); return item ? ok({ deleted: true }) : fail("Inventory item not found", 404); } catch (error) { return handleError(error); } }

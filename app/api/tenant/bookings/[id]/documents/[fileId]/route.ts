import { readFile } from "node:fs/promises";
import path from "node:path";
import mongoose from "mongoose";
import { fail, handleError, requireApiRole } from "@/lib/api";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import Booking from "@/models/Booking";
import { fetchBookingDocument } from "@/lib/cloudinary";

type Ctx = { params: Promise<{ id: string; fileId: string }> };
type Doc = { fileId?: string; fileName?: string };
const types: Record<string, string> = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png" };

/**
 * Agency staff open a visa / permit document uploaded with a package booking.
 * Only files listed on that booking (this business) are served.
 */
export async function GET(_request: Request, { params }: Ctx) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { id, fileId: rawFileId } = await params;
    const fileId = decodeURIComponent(rawFileId);
    const cloud = fileId.startsWith("cld:");
    if (!mongoose.isValidObjectId(id) || (!cloud && !/^[0-9a-f-]{36}\.(pdf|jpg|png)$/.test(fileId))) return fail("Document not found", 404);
    const business = await getBusiness();
    const booking = await (await tenantModel(Booking)).collection.findOne({ _id: new mongoose.Types.ObjectId(id), businessId: business._id }, { projection: { travelCompliance: 1, travellerCompliance: 1 } });
    if (!booking) return fail("Document not found", 404);
    const listed = [booking.travelCompliance?.visa, booking.travelCompliance?.permit, ...((booking.travellerCompliance as Array<{ visa?: { documents?: Doc[] }; permit?: { documents?: Doc[] } }> | null) ?? []).flatMap((entry) => [entry.visa, entry.permit])]
      .flatMap((answer) => ((answer?.documents ?? []) as Doc[]))
      .find((document) => document.fileId === fileId);
    if (!listed) return fail("Document not found", 404);
    const name = String(listed.fileName || "document").replace(/[^\w.\- ]/g, "_");
    const extension = name.split(".").pop()?.toLowerCase() || "";
    // Cloudinary (authenticated) documents; older uploads were kept on the portal disk.
    const file = cloud ? await fetchBookingDocument(fileId) : { body: new Uint8Array(await readFile(path.join(process.cwd(), ".data", "booking-documents", String(business._id), fileId))), contentType: types[fileId.split(".").pop() || ""] || "" };
    if (!file) return fail("Document not found", 404);
    const contentType = types[extension] || (file.contentType !== "application/octet-stream" ? file.contentType : "") || "application/octet-stream";
    return new Response(file.body, { headers: { "Content-Type": contentType, "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "private, no-store" } });
  } catch (error) {
    return handleError(error);
  }
}

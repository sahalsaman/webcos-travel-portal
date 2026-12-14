import { getBrand, getBusiness } from "@/lib/business";
import { getTripBySlug } from "@/lib/data";
import { createPackageDetailPdf } from "@/lib/package-detail-pdf";
import { tenantModel } from "@/lib/tenant-db";
import Destination from "@/models/Destination";

const phone = (code?: string, number?: string) => number?.trim() ? `${(code ?? "").trim()} ${number.trim()}`.trim() : "";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const trip = await getTripBySlug(id);
  if (!trip) return Response.json({ error: "Package not found" }, { status: 404 });

  // Agency contact details (Business record) and the package's destination (description + photo).
  const [brand, business, destination] = await Promise.all([
    getBrand(),
    getBusiness(),
    (async () => (await tenantModel(Destination)).findOne({ status: "active", title: new RegExp(`^${trip.destination.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i") }).select("title description images").lean<{ title?: string; description?: string; images?: string[] }>())().catch(() => null),
  ]);
  const contact = {
    phone: phone(business.businessPhoneCountryCode, business.businessPhone),
    whatsapp: phone(business.BusinessWhatsappCountryCode, business.businessWhatsapp),
    email: business.businessEmail || "",
    address: business.address || "",
  };

  // Relative image paths (e.g. a logo under /public) resolve against this portal.
  const pdf = await createPackageDetailPdf(trip, { ...brand, ...contact }, new URL(request.url).origin, destination);
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${trip.slug}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}

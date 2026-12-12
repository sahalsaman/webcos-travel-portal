import type { z } from "zod";
import type { bookingSchema } from "@/lib/validations";

type BookingInput = z.infer<typeof bookingSchema>;
type Answer = { hasDocument: boolean; documents: Array<{ label: string; fileId: string; fileName: string }> };
type TripRules = { country?: string | null; visaRequired?: boolean | null; permitRequired?: boolean | null; visaDocuments?: string[] | null; permitDocuments?: string[] | null };

/** Asked from a foreign national without an Indian visa on a domestic (India) package; matches the storefront. */
export const INDIA_VISA_DOCUMENTS = ["Passport copy", "Passport-size photo"];

/**
 * Visa / permit answers for a package booking.
 *
 * Each traveller says whether they already hold the visa/permit; travellers
 * without one upload the required documents. When anyone is missing a
 * document the whole booking becomes an ENQUIRY: it is saved without payment
 * and the agency contacts the customer (no flights are booked).
 * Older clients send a single booking-level answer; it is treated as applying
 * to every traveller.
 */
export function evaluateCompliance(trip: TripRules, body: BookingInput) {
  const travellers = body.travellerCompliance?.length ? body.travellerCompliance : null;
  const domestic = String(trip.country || "India").trim().toLowerCase() === "india";
  const required = (kind: "visa" | "permit") => Boolean(kind === "visa" ? trip.visaRequired : trip.permitRequired);
  // Domestic packages with no requirement still ask foreign nationals about an Indian visa.
  const indiaVisa = domestic && !trip.visaRequired && !trip.permitRequired && Boolean(travellers?.some((traveller) => traveller.visa));
  const kinds = (["visa", "permit"] as const).filter((kind) => required(kind) || (kind === "visa" && indiaVisa));
  const wanted = (kind: "visa" | "permit") => (required(kind) ? ((kind === "visa" ? trip.visaDocuments : trip.permitDocuments) ?? []) : INDIA_VISA_DOCUMENTS).filter(Boolean);
  const missing = { visa: 0, permit: 0 };
  const aggregated: Partial<Record<"visa" | "permit", Answer>> = {};

  for (const kind of kinds) {
    if (travellers) {
      if (travellers.length !== body.seats) return { error: "Answer the visa / permit question for every traveller" } as const;
      const documents: Answer["documents"] = [];
      for (const traveller of travellers) {
        const answer = traveller[kind];
        if (!answer) return { error: `${kind === "visa" ? "Visa" : "Permit"} information is required for ${traveller.label}` } as const;
        if (answer.hasDocument) continue;
        missing[kind] += 1;
        const uploaded = new Set(answer.documents.map((document) => document.label));
        const absent = wanted(kind).find((label) => !uploaded.has(label));
        if (absent) return { error: `Upload ${absent} for ${traveller.label}` } as const;
        documents.push(...answer.documents.map((document) => ({ ...document, label: `${traveller.label}: ${document.label}` })));
      }
      aggregated[kind] = { hasDocument: missing[kind] === 0, documents };
    } else {
      const answer = body.travelCompliance?.[kind];
      if (!answer) return { error: `${kind === "visa" ? "Visa" : "Permit"} information is required` } as const;
      if (!answer.hasDocument) {
        const uploaded = new Set(answer.documents.map((document) => document.label));
        const absent = wanted(kind).find((label) => !uploaded.has(label));
        if (absent) return { error: `Upload all required ${kind} documents` } as const;
        missing[kind] = body.seats;
      }
      aggregated[kind] = answer;
    }
  }
  return { error: null, enquiry: missing.visa + missing.permit > 0, missing, travelCompliance: aggregated, travellerCompliance: travellers } as const;
}

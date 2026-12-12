import { callBenzyFlight } from "@/lib/benzy-flight";

type Json = Record<string, unknown>;
// GetTravelCheckList field → CreateItinerary traveller field. Every field the
// checklist marks "1" is mandatory for the airline and must carry a value.
const CHECKLIST_FIELDS: Record<string, { field: string; label: string }> = {
  Nationality: { field: "Nationality", label: "nationality" },
  VisaType: { field: "VisaType", label: "visa type" },
  PDOE: { field: "PDOE", label: "passport expiry date" },
  PLI: { field: "PLI", label: "passport place of issue" },
  PassportNo: { field: "PassportNo", label: "passport number" },
  DOB: { field: "DOB", label: "date of birth" },
  PDOI: { field: "PDOI", label: "passport issue date" },
  PANNo: { field: "PANNo", label: "PAN number" },
};

/** Calls GetTravelCheckList (mandatory before CreateItinerary) and returns the first missing mandatory traveller field. */
export async function missingChecklistField(itinerary: Json) {
  const checklist = await callBenzyFlight("travel-checklist", { TUI: itinerary.TUI }) as Json;
  const required = new Set<string>();
  (Array.isArray(checklist.TravellerCheckList) ? checklist.TravellerCheckList as Json[] : []).forEach((entry) => {
    Object.entries(entry).forEach(([key, value]) => { if (Number(value) === 1) required.add(key); });
  });
  for (const traveller of itinerary.Travellers as Json[]) {
    for (const key of required) {
      const rule = CHECKLIST_FIELDS[key];
      if (!rule) continue; // EmigCheck is a yes/no flag (EmigrationCheck), always sent.
      const value = traveller[rule.field];
      if (value === undefined || value === null || String(value).trim() === "") {
        return `${[traveller.FName, traveller.LName].filter(Boolean).join(" ") || "A traveller"}: the airline requires the ${rule.label}.`;
      }
    }
  }
  return null;
}


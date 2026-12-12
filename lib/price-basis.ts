/**
 * How an optional package extra (hotel upgrade, add-on) is charged.
 * Infants travel free and are not counted.
 */
export const PRICE_BASES = ["person", "couple", "room", "family", "booking"] as const;
export type PriceBasis = (typeof PRICE_BASES)[number];

export const PRICE_BASIS_LABELS: Record<PriceBasis, string> = {
  person: "Per person",
  couple: "Per couple",
  room: "Per room",
  family: "Per family",
  booking: "Per booking (all travellers)",
};

export type PaxCount = { adults: number; childrenWithBed?: number; childrenWithoutBed?: number; infants?: number; rooms?: number };

/** Units to charge: person = adults + children; couple = every 2; room = 2 per room (adults + children with bed); family = up to 4; booking = 1. */
export function basisQuantity(basis: string | undefined, pax: PaxCount) {
  const people = Math.max(1, pax.adults + (pax.childrenWithBed ?? 0) + (pax.childrenWithoutBed ?? 0));
  switch (basis) {
    case "couple": return Math.ceil(people / 2);
    // The rooms the traveller booked, else 2 per room (adults + children with bed).
    case "room": return Math.max(1, pax.rooms || Math.ceil((pax.adults + (pax.childrenWithBed ?? 0)) / 2));
    case "family": return Math.ceil(people / 4);
    case "booking": return 1;
    default: return people;
  }
}

export const basisUnit = (basis: string | undefined) => ({ couple: "couple", room: "room", family: "family", booking: "booking" } as Record<string, string>)[basis || ""] || "person";

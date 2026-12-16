// Pure rule shared with voibee/lib/hotel-occupancy.ts (keep both the same).
/**
 * Who fits in a room and what is charged per night (no extra beds).
 * `capacity` = Maximum occupancy: most guests per room, adults + children together.
 * Adults:   `included` ("Sleeps", default capacity) = adults covered by the room rate. Adults above it pay
 *           `extraAdultPrice` each.
 * Children: `maxChildren` = most children per room (empty = capacity); `freeChildren` = children covered by
 *           the room rate. Other children pay `childPrice` each.
 * More guests than the maximum occupancy (or more children than their maximum) need another room. Infants are always free and not counted.
 * `extraBedPrice` is accepted for old callers and ignored.
 */
export function roomOccupancy(input: { rooms: number; capacity: number; included?: number | null; extraAdultPrice?: number | null; maxChildren?: number | null; freeChildren?: number | null; childPrice?: number | null; extraBedPrice?: number | null; adults: number; children: number }) {
  const rooms = Math.max(1, Math.floor(Number(input.rooms) || 1));
  const lines: Array<{ label: string; quantity: number; unitPrice: number }> = [];
  const adults = Math.max(0, Number(input.adults) || 0);
  const children = Math.max(0, Number(input.children) || 0);
  if (adults < 1) return { error: "Add at least one adult", lines, guests: 1, freeChildren: 0 };
  const maxAdults = Math.max(1, Number(input.capacity) || 1);
  const includedAdults = Math.min(maxAdults, Math.max(1, Number(input.included) || maxAdults));
  const maxChildren = input.maxChildren === null || input.maxChildren === undefined || Number.isNaN(Number(input.maxChildren)) ? maxAdults : Math.max(0, Number(input.maxChildren));
  const includedChildren = Math.min(maxChildren, Math.max(0, Number(input.freeChildren) || 0));
  if (adults + children > maxAdults * rooms) return { error: `This room takes at most ${maxAdults} guest${maxAdults === 1 ? "" : "s"} (adults + children). Add another room.`, lines, guests: adults + children, freeChildren: 0 };
  if (children > maxChildren * rooms) return { error: maxChildren ? `This room takes at most ${maxChildren} child${maxChildren === 1 ? "" : "ren"}. Add another room.` : "This room does not take children. Choose another room.", lines, guests: adults + children, freeChildren: 0 };
  const extraAdults = Math.max(0, adults - includedAdults * rooms);
  const freeChildren = Math.min(children, includedChildren * rooms);
  const payingChildren = children - freeChildren;
  const extraAdultPrice = Math.max(0, Number(input.extraAdultPrice) || 0);
  const childPrice = Math.max(0, Number(input.childPrice) || 0);
  if (extraAdults > 0 && extraAdultPrice > 0) lines.push({ label: `Extra adult${extraAdults === 1 ? "" : "s"} (per night)`, quantity: extraAdults, unitPrice: extraAdultPrice });
  if (payingChildren > 0 && childPrice > 0) lines.push({ label: `Child${payingChildren === 1 ? "" : "ren"} (per night)`, quantity: payingChildren, unitPrice: childPrice });
  return { error: "", lines, guests: Math.max(1, adults + children), freeChildren };
}

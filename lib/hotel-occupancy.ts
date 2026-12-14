// Pure rule shared with voibee/lib/hotel-occupancy.ts (keep both the same).
/**
 * Children and extra beds for a hotel stay (per night). Free children (per room)
 * share existing beds and don't count towards capacity; other children pay the
 * child rate. Guests beyond capacity need an extra bed — one per room, and only
 * if the room has an extra-bed rate. Infants are always free and not counted.
 */
/**
 * `capacity` = most guests a room takes before an extra bed; `included` ("Sleeps", default capacity) = people
 * covered by the room rate. Adults above `included`, up to `capacity`, pay `extraAdultPrice` per night each.
 */
export function roomOccupancy(input: { rooms: number; capacity: number; included?: number | null; extraAdultPrice?: number | null; freeChildren?: number | null; childPrice?: number | null; extraBedPrice?: number | null; adults: number; children: number }) {
  const rooms = Math.max(1, input.rooms);
  const capacity = Math.max(1, Number(input.capacity) || 1) * rooms;
  const freeChildren = Math.min(input.children, Math.max(0, Number(input.freeChildren) || 0) * rooms);
  const payingChildren = input.children - freeChildren;
  const occupants = input.adults + payingChildren;
  const extraBeds = Math.max(0, occupants - capacity);
  const extraBedPrice = Math.max(0, Number(input.extraBedPrice) || 0);
  const lines: Array<{ label: string; quantity: number; unitPrice: number }> = [];
  if (input.adults < 1) return { error: "Add at least one adult", lines, guests: 1 };
  const perRoom = Math.max(1, Number(input.capacity) || 1);
  const included = Math.min(perRoom, Math.max(1, Number(input.included) || perRoom));
  const extraAdultPrice = Math.max(0, Number(input.extraAdultPrice) || 0);
  const extraAdults = included < perRoom ? Math.min(Math.max(0, input.adults - included * rooms), (perRoom - included) * rooms) : 0;
  if (extraBeds > 0 && (!extraBedPrice || extraBeds > rooms)) {
    return { error: `This room sleeps ${input.capacity} per room${extraBedPrice ? " plus one extra bed" : ""}. Add another room.`, lines, guests: occupants };
  }
  const childPrice = Math.max(0, Number(input.childPrice) || 0);
  if (extraAdults > 0 && extraAdultPrice > 0) lines.push({ label: `Extra adult${extraAdults === 1 ? "" : "s"} (per night)`, quantity: extraAdults, unitPrice: extraAdultPrice });
  if (payingChildren > 0 && childPrice > 0) lines.push({ label: `Child${payingChildren === 1 ? "" : "ren"} (per night)`, quantity: payingChildren, unitPrice: childPrice });
  if (extraBeds > 0) lines.push({ label: `Extra bed${extraBeds === 1 ? "" : "s"} (per night)`, quantity: extraBeds, unitPrice: extraBedPrice });
  return { error: "", lines, guests: Math.max(1, input.adults + input.children), freeChildren };
}

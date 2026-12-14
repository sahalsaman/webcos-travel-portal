import { roomOccupancy } from "@/lib/hotel-occupancy";
import { activeSeasonPrice } from "@/lib/seasonal-price";
import { activityChildPolicy, paxPricing, type PaxLine } from "@/lib/child-pricing";

/**
 * Package price = the package's own price (its season on the travel date, per
 * traveller, with its child rules)
 *               + hotels: per room per night at the room's season rate on that night
 *               + included activities: per traveller at the activity's season on that day
 *               + add-on activities the traveller ticks (same rule).
 * The storefront shows the total for one adult in a twin-sharing room.
 * A temporary hotel uses the room rate saved in the package.
 * Copy: voibee/lib/package-pricing.ts (the portal charges; the website only estimates).
 */
export type Season = { name: string; startDate?: string; endDate?: string; price: number; offerPrice?: number; childPrice?: number; extraBedPrice?: number; extraAdultPrice?: number };
export type HotelRoom = { _id?: unknown; name?: string; category?: string; price?: number; capacity?: number; sleeps?: number | null; maxChildren?: number | null; freeChildren?: number; seasonalPrices?: Season[] };
export type ActivityRecord = { _id?: unknown; title?: string; images?: string[]; shortDescription?: string; basePrice?: number; childPrice?: number; freeChildren?: number; freeInfants?: number; infantPrice?: number | null; seasonalPrices?: Season[] };
export type PackageHotelOption = { hotel_id?: unknown; name?: string; image?: string; temporary?: boolean; isDefault?: boolean; room_id?: unknown; roomName?: string; roomRate?: number; capacity?: number; maxAdults?: number; extraAdultPrice?: number };
export type PackageDayActivity = { activity_id?: unknown; name?: string; price?: number };
export type PackageStayDay = { day?: number; title?: string; hotels?: PackageHotelOption[]; activity?: PackageDayActivity[] };
export type AddonActivity = { _id?: unknown; activity_id?: unknown; day?: number };
/** capacity = most guests before an extra bed; included = people covered by the rate ("Sleeps"). */
export type RoomChoice = { id: string; name: string; rate: number; capacity: number; included: number; maxChildren?: number | null; freeChildren: number; childRate: number; extraBedRate: number; extraAdultRate: number };
export type HotelPick = { day: number; option: number; roomId?: string };
export type StayPax = { adults: number; childrenWithBed?: number; childrenWithoutBed?: number; infants?: number };
export type StayNight = { day: number; date: string; dayTitle: string; option: number; name: string; roomId: string; roomName: string; rate: number; rooms: number; extras: Array<{ label: string; quantity: number; unitPrice: number; amount: number }>; isDefault: boolean; amount: number };
export type ActivityCharge = { id: string; day: number; date: string; name: string; adultPrice: number; lines: PaxLine[]; amount: number };

const DAY = 86_400_000;
const refId = (value: unknown) => value && typeof value === "object" && "_id" in value ? String((value as { _id: unknown })._id) : value ? String(value) : "";
const populated = <T,>(value: unknown) => value && typeof value === "object" && !(value instanceof Date) && ("_id" in value || "name" in value || "title" in value) ? value as T : null;
const hotelOf = (option: PackageHotelOption) => populated<{ name?: string; image?: string; rooms?: HotelRoom[] }>(option.hotel_id);
export const optionLabel = (option: PackageHotelOption) => option.name || hotelOf(option)?.name || "Hotel";
export const optionImage = (option: PackageHotelOption) => option.image || hotelOf(option)?.image || "";

/** "YYYY-MM-DD" of night/day `day` (1-based) of a trip starting on `start` ("YYYY-MM-DD"). */
export function tripDate(start: string, day: number) {
  const base = Date.parse(`${(start || new Date().toISOString()).slice(0, 10)}T12:00:00Z`);
  return new Date((Number.isFinite(base) ? base : Date.now()) + (Math.max(1, day) - 1) * DAY).toISOString().slice(0, 10);
}
const onDate = (date: string) => new Date(`${date}T12:00:00`);

/** Package's own adult price on a date (its seasonal prices; the Default season otherwise). */
export function packageAdultPrice(trip: { basePrice?: number; seasonalPrices?: Season[] }, date: string) {
  return Number(activeSeasonPrice(trip.seasonalPrices, onDate(date))?.displayPrice ?? trip.basePrice ?? 0);
}

function roomOn(room: HotelRoom, date: string) {
  const season = activeSeasonPrice(room.seasonalPrices, onDate(date));
  const raw = season as (typeof season & { extraAdultPrice?: number }) | null | undefined;
  return { rate: Number(season?.displayPrice || room.price || 0), childRate: Number(season?.childPrice || 0), extraBedRate: Number(season?.extraBedPrice || 0), extraAdultRate: Number(raw?.extraAdultPrice || 0) };
}

/** Room categories of one hotel option on a date; the agency's room first. */
export function roomChoices(option: PackageHotelOption, date: string): RoomChoice[] {
  const rooms = (hotelOf(option)?.rooms ?? []).filter((room) => room._id && roomOn(room, date).rate > 0);
  if (!rooms.length) {
    // Temporary hotel: the room rate covers `capacity` people; up to `maxAdults` adults per room, each extra adult at extraAdultPrice / night.
    const included = Math.max(1, Number(option.capacity) || 2);
    return [{ id: refId(option.room_id) || "room", name: option.roomName || "Room", rate: Math.max(0, Number(option.roomRate) || 0), capacity: Math.max(included, Number(option.maxAdults) || 0), included, freeChildren: 0, childRate: 0, extraBedRate: 0, extraAdultRate: Math.max(0, Number(option.extraAdultPrice) || 0) }];
  }
  const agencyRoom = rooms.find((room) => refId(room._id) === refId(option.room_id)) ?? rooms[0];
  return [agencyRoom, ...rooms.filter((room) => room !== agencyRoom)].map((room) => { const capacity = Math.max(1, Number(room.capacity) || 2); return { id: refId(room._id), name: room.name || room.category || "Room", capacity, included: Math.min(capacity, Math.max(1, Number(room.sleeps) || capacity)), maxChildren: room.maxChildren ?? null, freeChildren: Math.max(0, Number(room.freeChildren) || 0), ...roomOn(room, date) }; });
}

/** Days with a hotel (one night each) and the default option. */
export function stayDays(itinerary: PackageStayDay[] = []) {
  return itinerary.flatMap((day, position) => {
    const options = day.hotels ?? [];
    return options.length ? [{ day: Number(day.day) || position + 1, title: day.title || "", options, defaultIndex: Math.max(0, options.findIndex((option) => option.isDefault)) }] : [];
  });
}

/** Hotels for the whole trip: chosen option + room category per night, `rooms` rooms. */
export function stayPricing(itinerary: PackageStayDay[], picks: HotelPick[], rooms: number, pax: StayPax, startDate: string) {
  const roomCount = Math.max(1, Math.floor(Number(rooms) || 1));
  let error = "";
  const nights: StayNight[] = stayDays(itinerary).map((day) => {
    const date = tripDate(startDate, day.day);
    const pick = picks.find((item) => item.day === day.day);
    const index = pick && day.options[pick.option] ? pick.option : day.defaultIndex;
    const option = day.options[index];
    const choices = roomChoices(option, date);
    const room = choices.find((choice) => choice.id === pick?.roomId) ?? choices[0];
    // Adults above "Sleeps", up to the room's maximum, pay the extra adult rate per night (lib/hotel-occupancy.ts).
    const occupancy = roomOccupancy({ rooms: roomCount, capacity: room.capacity, included: room.included, extraAdultPrice: room.extraAdultRate, maxChildren: room.maxChildren, freeChildren: room.freeChildren, childPrice: room.childRate, extraBedPrice: room.extraBedRate, adults: pax.adults, children: Math.max(0, Number(pax.childrenWithBed) || 0) });
    if (occupancy.error && !error) error = `Night ${day.day} (${optionLabel(option)}, ${room.name}): ${occupancy.error}`;
    const extras = occupancy.lines.map((line) => ({ label: line.label.replace(" (per night)", ""), quantity: line.quantity, unitPrice: line.unitPrice, amount: line.quantity * line.unitPrice }));
    return { day: day.day, date, dayTitle: day.title, option: index, name: optionLabel(option), roomId: room.id, roomName: room.name, rate: room.rate, rooms: roomCount, extras, isDefault: index === day.defaultIndex && room.id === choices[0].id, amount: room.rate * roomCount + extras.reduce((sum, item) => sum + item.amount, 0) };
  });
  return { nights, amount: nights.reduce((sum, night) => sum + night.amount, 0), rooms: roomCount, error };
}

export const maxRooms = (pax: StayPax) => Math.max(1, Math.floor(Number(pax.adults) || 1));
export function minRooms(itinerary: PackageStayDay[], picks: HotelPick[], pax: StayPax, startDate: string) {
  for (let rooms = 1; rooms <= maxRooms(pax); rooms += 1) if (!stayPricing(itinerary, picks, rooms, pax, startDate).error) return rooms;
  return maxRooms(pax);
}

/** One activity for the group on a date: its season price and child/infant rules. */
export function activityCharge(activity: ActivityRecord, date: string, pax: StayPax) {
  const season = activeSeasonPrice(activity.seasonalPrices, onDate(date));
  const adultPrice = Number(season?.displayPrice ?? activity.basePrice ?? 0);
  const policy = activityChildPolicy({ ...activity, childPrice: season ? Number(season.childPrice || 0) : activity.childPrice });
  const priced = paxPricing(adultPrice, policy, { adults: pax.adults, childrenWithoutBed: (pax.childrenWithBed ?? 0) + (pax.childrenWithoutBed ?? 0), infants: pax.infants });
  return { adultPrice, lines: priced.lines, amount: priced.total };
}

/** Activities included in the itinerary (inventory activities by season; others at the price saved in the package; infants free). */
export function includedActivities(itinerary: PackageStayDay[], pax: StayPax, startDate: string): ActivityCharge[] {
  return itinerary.flatMap((day, position) => (day.activity ?? []).map((item, index) => {
    const dayNumber = Number(day.day) || position + 1;
    const date = tripDate(startDate, dayNumber);
    const record = populated<ActivityRecord>(item.activity_id);
    const charge = record ? activityCharge(record, date, pax) : activityCharge({ basePrice: Number(item.price) || 0, freeInfants: 99 }, date, pax);
    return { id: refId(item.activity_id) || `day${dayNumber}-${index}`, day: dayNumber, date, name: item.name || record?.title || "Activity", ...charge };
  })).filter((item) => item.amount > 0 || item.adultPrice > 0);
}

/** Add-on activities the traveller ticked (ids of the package's add-on activities). */
export function addonActivities(addons: AddonActivity[] = [], chosen: string[], pax: StayPax, startDate: string): ActivityCharge[] {
  const wanted = new Set(chosen);
  return addons.flatMap((addon) => {
    const record = populated<ActivityRecord>(addon.activity_id);
    const id = refId(addon.activity_id);
    if (!record || !wanted.has(id)) return [];
    const day = Math.max(1, Number(addon.day) || 1);
    const date = tripDate(startDate, day);
    return [{ id, day, date, name: record.title || "Activity", ...activityCharge(record, date, pax) }];
  });
}

/** Storefront price for one adult on a start date: own price + default hotels (twin sharing) + included activities. */
export function packageFromPrice(trip: { basePrice?: number; seasonalPrices?: Season[]; itinerary?: PackageStayDay[] }, startDate: string, ownAdultPrice?: number) {
  const own = ownAdultPrice ?? packageAdultPrice(trip, startDate);
  const hotels = stayDays(trip.itinerary).reduce((sum, day) => sum + (roomChoices(day.options[day.defaultIndex], tripDate(startDate, day.day))[0]?.rate ?? 0) / 2, 0);
  const activities = includedActivities(trip.itinerary ?? [], { adults: 1 }, startDate).reduce((sum, item) => sum + item.adultPrice, 0);
  return Math.round(own + hotels + activities);
}

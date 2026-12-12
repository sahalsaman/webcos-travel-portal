import { basisQuantity, type PaxCount } from "@/lib/price-basis";

type HotelOption = { hotel_id?: unknown; name?: string; isDefault?: boolean; extraPrice?: number; priceBasis?: string };
type TripExtras = { itinerary?: Array<{ day?: number; title?: string; hotels?: HotelOption[] }>; addons?: Array<{ _id?: unknown; name: string; image?: string; description?: string; price?: number; priceBasis?: string }> };

const hotelName = (option: HotelOption) => option.name || String((option.hotel_id as { name?: string } | null)?.name || "") || "Hotel";
const defaultIndex = (options: HotelOption[]) => Math.max(0, options.findIndex((option) => option.isDefault));

/**
 * Hotel choices (per itinerary day) and add-ons for a package booking, priced
 * from the PACKAGE — never from the browser. The default hotel of a day is in
 * the package price; another option adds extraPrice × units of its price basis.
 */
export function packageExtras(trip: TripExtras, input: { hotelChoices?: Array<{ day: number; option: number }>; addonIds?: string[] }, pax: PaxCount, options: { skipHotels?: boolean } = {}) {
  // Package hotels are priced per room by season in lib/package-pricing.ts.
  const hotels = options.skipHotels ? [] : (trip.itinerary ?? []).flatMap((day, position) => {
    const options = day.hotels ?? [];
    if (options.length < 2) return [];
    const dayNumber = Number(day.day) || position + 1;
    const requested = input.hotelChoices?.find((choice) => choice.day === dayNumber)?.option;
    const chosen = requested !== undefined && options[requested] ? requested : defaultIndex(options);
    const option = options[chosen];
    const isDefault = chosen === defaultIndex(options);
    const unitPrice = isDefault ? 0 : Number(option.extraPrice || 0);
    const quantity = basisQuantity(option.priceBasis, pax);
    return [{ day: dayNumber, dayTitle: day.title || "", option: chosen, name: hotelName(option), isDefault, unitPrice, priceBasis: option.priceBasis || "person", quantity, amount: unitPrice * quantity }];
  });
  const wanted = new Set(input.addonIds ?? []);
  const addons = (trip.addons ?? []).filter((addon) => wanted.has(String(addon._id))).map((addon) => {
    const unitPrice = Number(addon.price || 0);
    const quantity = basisQuantity(addon.priceBasis, pax);
    return { id: String(addon._id), name: addon.name, image: addon.image || "", unitPrice, priceBasis: addon.priceBasis || "person", quantity, amount: unitPrice * quantity };
  });
  const hotelAmount = hotels.reduce((sum, item) => sum + item.amount, 0);
  const addonAmount = addons.reduce((sum, item) => sum + item.amount, 0);
  return { hotels, addons, hotelAmount, addonAmount, amount: hotelAmount + addonAmount };
}

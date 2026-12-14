import { fail } from "@/lib/api";
import { tenantModel } from "@/lib/tenant-db";
import Hotel from "@/models/Hotel";
import HotelReservation from "@/models/HotelReservation";
import { activeSeasonPrice, type SeasonalPrice } from "@/lib/seasonal-price";
import { roomOccupancy } from "@/lib/hotel-occupancy";

type ReservationInput = {
  hotelId: string; roomId: string; rooms: number; guests: number; adults?: number; children?: number; infants?: number; checkIn: string; checkOut: string; status: string; selectedAddons?: string[];
};

export async function prepareHotelReservation(input: ReservationInput, excludeId?: string) {
  const hotels = await tenantModel(Hotel);
  const hotel = await hotels.findById(input.hotelId).select("name rooms additianalInclude additionalTax taxPercentage").lean();
  if (!hotel) throw fail("Selected hotel was not found", 404);

  const room = hotel.rooms.find((item: { _id: unknown }) => String(item._id) === input.roomId);
  if (!room) throw fail("Selected room was not found", 404);

  const reservations = await tenantModel(HotelReservation);
  const overlap: Record<string, unknown> = {
    hotel: input.hotelId,
    roomId: input.roomId,
    status: { $ne: "cancelled" },
    checkIn: { $lt: new Date(input.checkOut) },
    checkOut: { $gt: new Date(input.checkIn) },
  };
  if (excludeId) overlap._id = { $ne: excludeId };
  const totals = await reservations.aggregate<{ _id: null; booked: number }>([
    { $match: overlap },
    { $group: { _id: null, booked: { $sum: "$rooms" } } },
  ]);
  const booked = totals[0]?.booked ?? 0;
  // Cancelling never fails on capacity or availability (rates may have changed since booking).
  const cancelling = input.status === "cancelled";
  if (!cancelling && booked + input.rooms > room.numberOfRooms) {
    throw fail(`Only ${Math.max(0, room.numberOfRooms - booked)} ${room.category} room(s) are available for these dates`, 422);
  }

  const nights = Math.max(1, Math.ceil((new Date(input.checkOut).getTime() - new Date(input.checkIn).getTime()) / 86_400_000));
  const season = activeSeasonPrice(room.seasonalPrices as SeasonalPrice[] | undefined, new Date(`${input.checkIn}T12:00:00`));
  const unitPrice = season?.displayPrice ?? room.price;
  if (!(Number(unitPrice) > 0)) throw fail(`${room.category} has no nightly price yet. Please contact the agency.`, 422);
  const rates = (season ?? room.seasonalPrices?.[0] ?? {}) as { childPrice?: number; extraBedPrice?: number; extraAdultPrice?: number };
  const occupancy = roomOccupancy({ rooms: input.rooms, capacity: room.capacity, included: (room as { sleeps?: number | null }).sleeps, extraAdultPrice: rates.extraAdultPrice, maxChildren: (room as { maxChildren?: number | null }).maxChildren, freeChildren: room.freeChildren, childPrice: rates.childPrice, extraBedPrice: rates.extraBedPrice, adults: input.adults ?? input.guests, children: input.adults === undefined ? 0 : input.children ?? 0 });
  if (occupancy.error && !cancelling) throw fail(occupancy.error, 422);
  const addonNames = [...new Set(input.selectedAddons ?? [])];
  const configuredAddons = hotel.additianalInclude ?? [];
  const selectedAddons = addonNames.map((name) => configuredAddons.find((addon: { name: string }) => addon.name === name)).filter((addon): addon is { name: string; price?: number } => Boolean(addon)).map((addon) => ({ name: addon.name, price: Number(addon.price) || 0 }));
  if (selectedAddons.length !== addonNames.length) throw fail("One or more selected hotel add-ons are unavailable", 422);
  const addonTotal = selectedAddons.reduce((total, addon) => total + addon.price, 0);
  const priceLines = [
    { label: `${room.category} room${input.rooms === 1 ? "" : "s"}`, quantity: input.rooms * nights, unitPrice, amount: unitPrice * input.rooms * nights },
    ...occupancy.lines.map((line) => ({ label: line.label, quantity: line.quantity * nights, unitPrice: line.unitPrice, amount: line.unitPrice * line.quantity * nights })),
  ];
  return {
    hotel: hotel._id,
    roomId: room._id,
    hotelName: hotel.name,
    roomType: room.category,
    selectedAddons,
    guests: occupancy.guests,
    adults: input.adults ?? input.guests,
    children: input.adults === undefined ? 0 : input.children ?? 0,
    infants: input.infants ?? 0,
    priceLines,
    amount: (priceLines.reduce((sum, line) => sum + line.amount, 0) + addonTotal) * (hotel.additionalTax ? 1 + (hotel.taxPercentage ?? 0) / 100 : 1),
  };
}

export { roomOccupancy };

import { z } from "zod";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { amount, geminiJson, seasonRange, text, textList } from "@/lib/gemini";
import { BED_TYPES, MEAL_PLANS, OCCUPANCIES, ROOM_AMENITIES, ROOM_CATEGORIES, ROOM_TYPES, VIEW_TYPES } from "@/lib/hotel-options";
import { COUNTRY_OPTIONS } from "@/lib/constants";

const pick = (value: unknown, options: readonly string[], fallback: string) => options.find((option) => option.toLowerCase() === text(value).toLowerCase()) ?? fallback;
const record = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : {};

/** AI hotel draft in the hotel form's shape (rooms, seasonal rates, child and extra-bed rules, add-ons). Nothing is saved here. */
export async function POST(request: Request) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { prompt } = z.object({ prompt: z.string().trim().min(3).max(2000) }).parse(await request.json());
    const data = await geminiJson(`Create one hotel for a travel agency's inventory from the request. Return ONLY JSON:
{"name":"","description":"","propertyHighlights":[""],"country":"","state":"","city":"","facilities":[""],"additionalTax":false,"taxLabel":"GST","taxPercentage":0,
"rooms":[{"name":"","description":"","category":"","roomType":"","bedType":"","viewType":"","capacity":2,"numberOfRooms":1,"freeChildren":0,"amenities":[""],
"seasons":[{"name":"Default","start":"","end":"","mealPlan":"CP","price":0,"offerPrice":0,"extraChildPrice":0,"extraBedPrice":0,"extraAdultPrice":0}]}],
"addons":[{"name":"","description":"","price":0}]}
Rules:
- 2 to 4 room categories. category one of: ${ROOM_CATEGORIES.join(", ")}. roomType one of: ${ROOM_TYPES.join(", ")}. bedType one of: ${BED_TYPES.join(", ")}. viewType one of: ${VIEW_TYPES.join(", ")}. capacity one of: ${OCCUPANCIES.join(", ")}. amenities from: ${ROOM_AMENITIES.join(", ")}.
- Prices are per room per night in INR, realistic for the place. The first season is "Default" with empty start/end. Add peak/off seasons only when the place has clear seasons; start/end as "MM-DD" (they repeat every year).
- freeChildren (0, 1 or 2) = children per room who stay free; extraChildPrice = per extra child per night; extraBedPrice = per extra bed per night (0 if no extra bed). mealPlan one of: ${MEAL_PLANS.join(", ")}.
- Do not invent a real hotel's contact details. Use "" / 0 / [] when unknown.
Request: ${prompt}`);
    const country = text(data.country);
    const rooms = (Array.isArray(data.rooms) ? data.rooms : []).map(record).slice(0, 6).map((room) => {
      const seasons = (Array.isArray(room.seasons) ? room.seasons : []).map(record).slice(0, 6).map((season, index) => ({
        name: index === 0 ? "Default" : text(season.name) || `Season ${index}`,
        ...(index === 0 ? { startDate: "", endDate: "" } : (([startDate, endDate]) => ({ startDate, endDate }))(seasonRange(season.start, season.end))),
        mealPlan: pick(season.mealPlan, MEAL_PLANS, "CP"), price: amount(season.price), offerPrice: amount(season.offerPrice), childPrice: amount(season.extraChildPrice), extraBedPrice: amount(season.extraBedPrice), extraAdultPrice: amount(season.extraAdultPrice), agentPrice: 0,
      })).filter((season, index) => index === 0 || (season.startDate && season.endDate));
      const numberOfRooms = Math.max(1, amount(room.numberOfRooms) || 1);
      const capacity = OCCUPANCIES.includes(amount(room.capacity)) ? amount(room.capacity) : 2;
      return {
        name: text(room.name), description: text(room.description), category: pick(room.category, ROOM_CATEGORIES, "Standard"), roomType: pick(room.roomType, ROOM_TYPES, "Double"), bedType: pick(room.bedType, BED_TYPES, "Double"), viewType: pick(room.viewType, VIEW_TYPES, "City"),
        capacity, numberOfRooms, availableRooms: numberOfRooms, occupiedRooms: 0, reservedRooms: 0, maintenanceRooms: 0, freeChildren: Math.min(2, amount(room.freeChildren)),
        amenities: textList(room.amenities).map((item) => pick(item, ROOM_AMENITIES, "")).filter(Boolean),
        seasonalPrices: seasons.length ? seasons : [{ name: "Default", startDate: "", endDate: "", mealPlan: "CP", price: 0, offerPrice: 0, childPrice: 0, extraBedPrice: 0, extraAdultPrice: 0, agentPrice: 0 }],
        price: seasons[0]?.offerPrice || seasons[0]?.price || 0, agentPrice: 0,
      };
    });
    if (!text(data.name)) return fail("AI could not create a hotel from this request. Add more details.", 422);
    return ok({
      name: text(data.name), description: text(data.description), propertyHighlights: textList(data.propertyHighlights), facilities: textList(data.facilities),
      country: COUNTRY_OPTIONS.find((option) => option.name.toLowerCase() === country.toLowerCase())?.name ?? country, state: text(data.state), city: text(data.city),
      status: "active", additionalTax: Boolean(data.additionalTax), taxLabel: text(data.taxLabel) || "GST", taxPercentage: Math.min(100, amount(data.taxPercentage)),
      rooms, additianalInclude: (Array.isArray(data.addons) ? data.addons : []).map(record).slice(0, 8).map((addon) => ({ name: text(addon.name), description: text(addon.description), price: amount(addon.price) })).filter((addon) => addon.name),
      images: [], image: "",
    });
  } catch (error) {
    if (error instanceof Error && !(error instanceof Response) && error.constructor === Error) return fail(error.message, 502);
    return handleError(error);
  }
}

import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { CLIMATE_OPTIONS, PACKAGE_SERVICES, type PackageService } from "@/lib/constants";
import { getBusinessCredentials } from "@/lib/business";
import { connectDB } from "@/lib/db";
import { tenantModel } from "@/lib/tenant-db";
import { seasonRange } from "@/lib/gemini";
import Hotel from "@/models/Hotel";
import Activity from "@/models/Activity";
import Vehicle from "@/models/Vehicle";
import { stockPhotoSearcher } from "@/lib/stock-photos";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const supportedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);

function string(value: unknown) { return typeof value === "string" ? value.trim() : ""; }
function number(value: unknown) { const parsed = Number(String(value ?? "").replace(/[^0-9.]/g, "")); return Number.isFinite(parsed) ? parsed : 0; }
function list(value: unknown) { return Array.isArray(value) ? value.map(string).filter(Boolean) : []; }
function climate(value: unknown) {
  const raw = string(value).toLowerCase();
  if ((CLIMATE_OPTIONS as readonly string[]).some((item) => item.toLowerCase() === raw)) return string(value);
  if (/monsoon|rain/.test(raw)) return "Rainy / Monsoon";
  if (/tropic|humid/.test(raw)) return "Tropical";
  if (/cold|snow|winter/.test(raw)) return "Cold";
  if (/cool|hill|mountain/.test(raw)) return "Cool";
  if (/dry|desert/.test(raw)) return "Dry";
  if (/warm|hot|summer/.test(raw)) return "Warm";
  if (/mild|temperate|pleasant/.test(raw)) return "Moderate";
  return "";
}
// Never synthesize a package cover from a stock-image search. An AI draft may
// carry a real supplied image URL, otherwise the package stays image-free until
// the tenant uploads/selects its own image.
function imageUrls(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && /^https?:\/\//i.test(item.trim())).map((item) => item.trim()) : [];
}
function suggestionList(value: unknown) { return Array.isArray(value) ? value.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object").map((item) => ({ name: string(item.name) || string(item.title), description: string(item.description), location: string(item.location) || string(item.destination) })).filter((item) => item.name) : []; }
function itinerary(value: unknown) {
  if (!Array.isArray(value)) return [];
  return value.map((item, index) => {
    if (typeof item === "string") return { day: index + 1, title: string(item), description: "", specials: [], highlights: [], schedule: [], sightseeing: [], activity: [] as Array<{ name: string; description: string; image: string; price: number }>, hotel: { name: "", roomRate: 0, sleeps: 2 }, transport: { name: "", description: "" }, meals: [] as Array<"breakfast" | "lunch" | "dinner"> };
    const day = item && typeof item === "object" ? item as Record<string, unknown> : {};
    const schedule = Array.isArray(day.schedule) ? day.schedule.map((entry) => {
      const value = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
      return { time: string(value.time), title: string(value.title) || string(value.activity), description: string(value.description) };
    }).filter((entry) => entry.time && entry.title) : [];
    const places = (key: "sightseeing" | "activity") => Array.isArray(day[key]) ? day[key].map((entry) => {
      const value = entry && typeof entry === "object" ? entry as Record<string, unknown> : {};
      return { name: string(value.name) || string(value.title), description: string(value.description), image: string(value.image) || string(value.photoUrl), price: number(value.pricePerPerson ?? value.price) };
    }).filter((entry) => entry.name) : [];
    const hotel = day.hotel && typeof day.hotel === "object" ? day.hotel as Record<string, unknown> : {};
    const transport = day.transport && typeof day.transport === "object" ? day.transport as Record<string, unknown> : {};
    const rawHighlights: unknown[] = Array.isArray(day.highlight_images) ? day.highlight_images : Array.isArray(day.highlights) ? day.highlights : [];
    const highlights = rawHighlights.map((image) => typeof image === "string" ? { image } : { image: string((image as Record<string, unknown>)?.image) }).filter((item) => item.image);
    return { day: number(day.day) || index + 1, title: string(day.title) || `Day ${index + 1}`, description: string(day.overview) || string(day.description), specials: list(day.special_highlights ?? day.specials), highlights, schedule, sightseeing: places("sightseeing"), activity: places("activity"), hotel: { name: string(hotel.name), roomRate: number(hotel.roomRatePerNight ?? hotel.roomRate), sleeps: number(hotel.sleeps) || 2 }, transport: { name: string(transport.name), description: string(transport.description) }, meals: list(day.meals).map((meal) => meal.toLowerCase()).filter((meal): meal is "breakfast" | "lunch" | "dinner" => meal === "breakfast" || meal === "lunch" || meal === "dinner") };
  }).filter((day) => day.title);
}
function services(value: unknown): PackageService[] {
  const aliases: Record<string, PackageService> = {
    flight: "flights", flights: "flights", hotel: "hotels", hotels: "hotels", "tour manager": "tour-manager", transport: "transportation", "ac transportation": "ac-premium-transportation", insurance: "travel-insurance", activity: "activities", activities: "activities", "welcome drink": "welcome-drink", water: "drinking-water", "first aid": "first-aid", "luggage assistance": "luggage-assistance",
  };
  return Array.from(new Set(list(value).map((item) => item.toLowerCase().replace(/[_-]/g, " ").replace(/\s+/g, " ").trim()).map((item) => aliases[item] ?? item.replace(/\s+/g, "-") as PackageService).filter((item): item is PackageService => (PACKAGE_SERVICES as readonly string[]).includes(item))));
}

async function normalize(data: Record<string, unknown>) {
  const destinations = suggestionList(data.destinations);
  const itineraryDays = itinerary(data.itinerary);
  const destination = string(data.destination) || string(data.location) || destinations[0]?.location || destinations[0]?.name || "";
  const durationDays = number(data.durationDays ?? data.duration ?? data.days) || itineraryDays.length || 1;
  return {
    title: string(data.title) || string(data.packageName) || (destination ? `${destination} Getaway` : ""), destination, country: string(data.country) || "India",
    durationDays, basePrice: number(data.basePrice ?? data.price ?? data.sellingPrice), description: string(data.description),
    inclusions: list(data.inclusions), exclusions: list(data.exclusions), itinerary: itineraryDays,
    pickupLocation: string(data.pickupLocation), category: string(data.category) || "Holiday Package",
    packageType: string(data.packageType) || "Standard", climate: climate(data.climate), tags: list(data.tags),
    images: imageUrls(data.images), includedServices: services(data.includedServices), fixedPrice: Boolean(data.fixedPrice), featured: Boolean(data.featured),
    suggestions: { destinations, hotels: suggestionList(data.hotels), transportation: suggestionList(data.transportation), activities: suggestionList(data.activities) },
    ...pricing(data),
  };
}

/** Seasonal own price (without hotels and activities) and child rules from the AI answer. */
function pricing(data: Record<string, unknown>) {
  const seasons = (Array.isArray(data.seasons) ? data.seasons : []).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object").slice(0, 6).map((season, index) => ({
    name: index === 0 ? "Default" : string(season.name) || `Season ${index}`, climate: "",
    ...(index === 0 ? { startDate: "", endDate: "" } : (([startDate, endDate]) => ({ startDate, endDate }))(seasonRange(season.start, season.end))),
    price: number(season.pricePerAdult ?? season.price), offerPrice: 0, agentPrice: 0,
  })).filter((season, index) => index === 0 || (season.startDate && season.endDate));
  const policy = data.childPolicy && typeof data.childPolicy === "object" ? data.childPolicy as Record<string, unknown> : {};
  const free = (value: unknown) => { const count = number(value); return count >= 99 ? 99 : Math.min(2, count); };
  const percent = (value: unknown) => value === null || value === undefined || value === "" ? null : Math.min(100, number(value));
  return {
    seasonalPrices: seasons,
    ...(seasons[0]?.price ? { basePrice: seasons[0].price } : {}),
    childPolicy: { freeChildren: free(policy.freeChildren), freeInfants: free(policy.freeInfants ?? 99), childWithBedPrice: percent(policy.childWithBedPercent), childWithoutBedPrice: percent(policy.childWithoutBedPercent), infantPrice: percent(policy.infantPercent), priceUnit: "percent" as const },
    addonActivityIdeas: (Array.isArray(data.addonActivities) ? data.addonActivities : []).filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object").map((item) => ({ name: string(item.name), day: Math.max(1, number(item.day) || 1) })).filter((item) => item.name).slice(0, 4),
  };
}

const sameName = (a: string, b: string) => { const x = a.toLowerCase().trim(), y = b.toLowerCase().trim(); return Boolean(x && y) && (x === y || x.includes(y) || y.includes(x)); };

/**
 * Links the AI draft to the agency's inventory: a hotel or activity with the same name
 * becomes the inventory record (priced by its seasons); others stay as a temporary
 * hotel / custom activity with the AI price. Add-on activities are kept only when found.
 */
async function linkInventory(draft: Awaited<ReturnType<typeof normalize>>) {
  await connectDB();
  const [hotels, activities, vehicles] = await Promise.all([
    (await tenantModel(Hotel)).find({ status: { $ne: "inactive" } }).select("name rooms._id rooms.name rooms.category rooms.price rooms.capacity").lean<Array<{ _id: unknown; name: string; rooms?: Array<{ _id: unknown; name?: string; category?: string; price?: number; capacity?: number }> }>>(),
    (await tenantModel(Activity)).find({ status: { $ne: "inactive" } }).select("title shortDescription images basePrice country").lean<Array<{ _id: unknown; title: string; shortDescription?: string; images?: string[]; basePrice?: number; country?: string }>>(),
    (await tenantModel(Vehicle)).find({ status: { $ne: "inactive" } }).select("name country").lean<Array<{ _id: unknown; name: string; country?: string }>>(),
  ]);
  const findActivity = (name: string) => activities.find((activity) => sameName(activity.title, name) && (!activity.country || !draft.country || activity.country.toLowerCase() === draft.country.toLowerCase()));
  const itinerary = draft.itinerary.map((day) => {
    const { hotel, transport, ...rest } = day;
    const match = hotel.name ? hotels.find((item) => sameName(item.name, hotel.name)) : undefined;
    const room = match?.rooms?.find((item) => Number(item.price) > 0) ?? match?.rooms?.[0];
    const option = match
      ? { hotel_id: String(match._id), room_id: room ? String(room._id) : null, roomName: room ? room.name || room.category || "" : "", isDefault: true, extraPrice: 0, priceBasis: "person", roomRate: 0, capacity: room?.capacity || 2 }
      : hotel.name ? { name: hotel.name, description: "", image: "", temporary: true, isDefault: true, extraPrice: 0, priceBasis: "person", roomRate: hotel.roomRate, capacity: hotel.sleeps } : null;
    const activity = rest.activity.map((item) => { const found = findActivity(item.name); return found ? { activity_id: String(found._id), name: found.title, description: found.shortDescription || item.description, image: found.images?.[0] || item.image, price: Number(found.basePrice) || 0 } : item; });
    // Transport: an inventory vehicle with the same name, else a temporary transport.
    const vehicle = transport.name ? vehicles.find((item) => sameName(item.name, transport.name) && (!item.country || !draft.country || item.country.toLowerCase() === draft.country.toLowerCase())) : undefined;
    const transports = vehicle ? [{ vehicle_id: String(vehicle._id) }] : transport.name ? [{ vehicle_id: null, title: transport.name, description: transport.description }] : [];
    return { ...rest, hotels: option ? [option] : [], transports, activity };
  });
  const addonActivities = draft.addonActivityIdeas.flatMap((idea) => { const found = findActivity(idea.name); return found ? [{ activity_id: String(found._id), day: Math.min(idea.day, Math.max(1, itinerary.length)) }] : []; });
  const missingActivities = draft.addonActivityIdeas.filter((idea) => !findActivity(idea.name)).map((idea) => ({ name: idea.name, description: "Suggested add-on activity", location: draft.destination }));
  return { ...draft, itinerary, addonActivities, suggestions: { ...draft.suggestions, activities: [...draft.suggestions.activities, ...missingActivities] }, linked: { hotels: itinerary.filter((day) => day.hotels[0] && "hotel_id" in day.hotels[0]).length, activities: itinerary.reduce((sum, day) => sum + day.activity.filter((item) => "activity_id" in item).length, 0), addons: addonActivities.length } };
}

export async function POST(request: Request) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const gemini = (await getBusinessCredentials()).find((credential) => credential.platform === "GEMINI_AI");
    const key = gemini?.apikey?.trim();
    if (!key) return fail("Add your Gemini AI API key in Settings → Integrations before generating a package", 503);
    const form = await request.formData();
    const file = form.get("file");
    const promptInput = form.get("prompt");
    const promptValue = typeof promptInput === "string" ? promptInput.trim() : "";
    if (!promptValue && !(file instanceof File)) return fail("Write a package request or attach a PDF or image", 422);
    if (file instanceof File && !supportedTypes.has(file.type)) return fail("Use a PDF, JPG, PNG, or WebP file", 422);
    if (file instanceof File && (!file.size || file.size > MAX_FILE_SIZE)) return fail("The file must be 10 MB or smaller", 422);

    const prompt = `Create one detailed travel package from the user's request and/or attached source file. Return ONLY valid JSON with this exact shape:
{"title":"","destination":"","country":"","durationDays":0,"basePrice":0,"description":"","images":[""],"inclusions":[""],"exclusions":[""],"itinerary":[{"day":1,"title":"","overview":"","special_highlights":[""],"highlight_images":[""],"schedule":[{"time":"08:00","activity":"","description":""}],"sightseeing":[{"name":"","photoUrl":"","description":""}],"activity":[{"name":"","photoUrl":"","description":"","pricePerPerson":0}],"hotel":{"name":"","roomRatePerNight":0,"sleeps":2},"transport":{"name":"","description":""},"meals":["breakfast"]}],"seasons":[{"name":"Default","start":"","end":"","pricePerAdult":0}],"childPolicy":{"freeChildren":0,"freeInfants":99,"childWithBedPercent":null,"childWithoutBedPercent":null,"infantPercent":null},"addonActivities":[{"name":"","day":1}],"pickupLocation":"","category":"Holiday Package","packageType":"Standard","climate":"","tags":[""],"includedServices":[""],"fixedPrice":false,"featured":false,"destinations":[{"name":"","description":"","location":""}],"hotels":[{"name":"","description":"","location":""}],"transportation":[{"name":"","description":"","location":""}],"activities":[{"name":"","description":"","location":""}]}
Pricing rules: hotels and activities are priced separately and added to the package price, so "seasons[].pricePerAdult" is ONLY the package's own part per adult (transport, guide, meals, entry tickets not listed as activities, margin) — never include hotels or activities in it. The first season is "Default" with empty start/end; add peak/off seasons only when the place has clear seasons, start/end as "MM-DD" (they repeat every year). Every day that ends with an overnight stay has "hotel" with the hotel name, a realistic room rate per night in INR and how many people a room sleeps; the last day usually has no hotel (empty name). "transport" is that day's vehicle or transfer (e.g. "Private Innova Crysta with driver", "Airport transfer by sedan"), empty name if none. "meals" lists only the included meals of the day from "breakfast", "lunch", "dinner". Activities have a realistic price per person in INR (0 if free). childPolicy: free counts are 0, 1, 2 or 99 (= all); percents are of the adult package price, null = same as adult. addonActivities: 0 to 4 optional extra activities a traveller could add, with the trip day. Rules: Do not invent facts. Use an empty string, 0, or [] when unavailable. Convert price to a number without currency symbols. Generate one complete itinerary object for every day in durationDays, with a meaningful overview, highlights, at least two time-wise schedule entries, sightseeing, and activities whenever the source supports them. Schedule time must use 24-hour HH:MM. For includedServices use only these IDs: ${PACKAGE_SERVICES.join(", ")}. The user request is: ${promptValue || "Use only the attached file."}`;
    const content = file instanceof File ? Buffer.from(await file.arrayBuffer()).toString("base64") : null;
    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite";
    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (file instanceof File && content) parts.push({ inlineData: { mimeType: file.type, data: content } });
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
      },
      signal: AbortSignal.timeout(60_000),
      body: JSON.stringify({
        contents: [{ role: "user", parts }],
        generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
      }),
    });
    const responseText = await response.text();
    let result: {
      error?: { message?: string };
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    } = {};
    try {
      result = responseText ? JSON.parse(responseText) as typeof result : {};
    } catch {
      return fail("Gemini returned an invalid response. Please try again.", 502);
    }
    if (!response.ok) return fail(result.error?.message || "Gemini could not read this request", 502);
    const text = (result.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "").trim();
    if (!text) return fail("Gemini did not return package details", 502);
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(text.replace(/^```json\s*|\s*```$/g, "")) as Record<string, unknown>;
    } catch {
      return fail("Gemini returned package details in an unreadable format. Please try again.", 502);
    }
    return ok(await withPhotos(await linkInventory(await normalize(parsed))));
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") return fail("Gemini took too long to respond. Please try again with a shorter prompt or a smaller file.", 504);
    return handleError(error);
  }
}

/**
 * Real photos for the draft from the agency's Unsplash / Pexels key: 1–5 package images,
 * an image for each sightseeing place (up to 12 searches) and day images taken from that
 * day's sightseeing photos (else one search for the day). AI-invented image links are
 * dropped when a photo service is connected, because they are usually broken.
 */
async function withPhotos<T extends { destination: string; country: string; images: string[]; itinerary: Array<{ title: string; highlights: Array<{ image: string }>; sightseeing: Array<{ name: string; image: string }> }> }>(draft: T) {
  const photos = await stockPhotoSearcher();
  if (!photos) return { ...draft, photos: { source: null, credits: [] as string[], message: "Add an Unsplash or Pexels API key in Settings → Integrations → Stock photos to get images automatically." } };
  const where = [draft.destination, draft.country].filter(Boolean).join(" ");
  const credits = new Set<string>();
  const take = (photo: { url: string; credit: string } & Parameters<typeof photos.use>[0]) => { credits.add(photo.credit); return photos.use(photo); };
  let budget = 12;
  const itinerary = [];
  for (const day of draft.itinerary) {
    const sightseeing = await Promise.all(day.sightseeing.map(async (place) => {
      if (budget <= 0) return { ...place, image: "" };
      budget -= 1;
      const [photo] = await photos.find(`${place.name} ${where}`, 1);
      return { ...place, image: photo ? take(photo) : "" };
    }));
    let highlights = sightseeing.filter((place) => place.image).slice(0, 2).map((place) => ({ image: place.image }));
    if (!highlights.length && budget > 0) {
      budget -= 1;
      const [photo] = await photos.find(`${day.title} ${where}`, 1);
      highlights = photo ? [{ image: take(photo) }] : [];
    }
    itinerary.push({ ...day, sightseeing, highlights });
  }
  const cover = await photos.find(`${where} travel`, 5);
  const fromDays = itinerary.flatMap((day) => day.sightseeing.map((place) => place.image)).filter(Boolean);
  const images = [...new Set([...cover.map(take), ...fromDays])].slice(0, 5);
  await photos.reportUsed();
  return { ...draft, images, itinerary, photos: { source: photos.source, credits: [...credits].slice(0, 30), message: photos.error || (images.length ? "" : "No photos were found for this destination. Add at least one image before saving.") } };
}

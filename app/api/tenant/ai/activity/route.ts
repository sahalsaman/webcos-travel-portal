import { z } from "zod";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { tenantModel } from "@/lib/tenant-db";
import { amount, geminiJson, seasonRange, text, textList } from "@/lib/gemini";
import { COUNTRY_OPTIONS } from "@/lib/constants";
import ActivityType from "@/models/ActivityType";

const record = (value: unknown) => value && typeof value === "object" ? value as Record<string, unknown> : {};
const slugify = (value: string) => value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

/** AI activity draft in the activity form's shape (seasonal prices, child and infant rules). Nothing is saved here. */
export async function POST(request: Request) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    const { prompt } = z.object({ prompt: z.string().trim().min(3).max(2000) }).parse(await request.json());
    await connectDB();
    const types = await (await tenantModel(ActivityType)).find({ status: "active" }).select("name").lean<Array<{ _id: unknown; name: string }>>();
    const data = await geminiJson(`Create one bookable activity or experience for a travel agency from the request. Return ONLY JSON:
{"title":"","type":"","destination":"","country":"","shortDescription":"","description":"","duration":"","highlights":[""],"inclusions":[""],"exclusions":[""],"importantInfo":[""],"meetingPoint":"",
"freeChildren":0,"freeInfants":99,"infantPrice":null,
"seasons":[{"name":"Default","start":"","end":"","adultPrice":0,"offerPrice":0,"childPrice":0}]}
Rules:
- type: the closest of these activity types: ${types.map((type) => type.name).join(", ") || "(none)"}.
- Prices per person in INR, realistic for the place. childPrice 0 = same as adult. The first season is "Default" with empty start/end; add peak/off seasons only when the activity has clear seasons, start/end as "MM-DD" (they repeat every year).
- freeChildren / freeInfants: how many travel free per booking (0, 1, 2, or 99 = all). infantPrice: null = same as adult.
- duration like "3 hours" or "Full day". Use "" / 0 / [] when unknown; do not invent contact details.
Request: ${prompt}`);
    const title = text(data.title);
    if (!title) return fail("AI could not create an activity from this request. Add more details.", 422);
    const type = types.find((item) => item.name.toLowerCase() === text(data.type).toLowerCase()) ?? types[0];
    const seasons = (Array.isArray(data.seasons) ? data.seasons : []).map(record).slice(0, 6).map((season, index) => ({
      name: index === 0 ? "Default" : text(season.name) || `Season ${index}`,
      ...(index === 0 ? { startDate: "", endDate: "" } : (([startDate, endDate]) => ({ startDate, endDate }))(seasonRange(season.start, season.end))),
      price: amount(season.adultPrice), offerPrice: amount(season.offerPrice), childPrice: amount(season.childPrice), agentPrice: 0,
    })).filter((season, index) => index === 0 || (season.startDate && season.endDate));
    const free = (value: unknown) => { const count = amount(value); return count >= 99 ? 99 : Math.min(2, count); };
    const country = text(data.country);
    return ok({
      title, slug: slugify(title), type: type ? String(type._id) : "", destination: text(data.destination), country: COUNTRY_OPTIONS.find((option) => option.name.toLowerCase() === country.toLowerCase())?.name ?? (country || "India"),
      shortDescription: text(data.shortDescription), description: text(data.description), duration: text(data.duration),
      highlights: textList(data.highlights), inclusions: textList(data.inclusions), exclusions: textList(data.exclusions), importantInfo: textList(data.importantInfo), meetingPoint: text(data.meetingPoint),
      seasonalPrices: seasons.length ? seasons : [{ name: "Default", startDate: "", endDate: "", price: 0, offerPrice: 0, childPrice: 0, agentPrice: 0 }],
      basePrice: seasons[0]?.offerPrice || seasons[0]?.price || 0, childPrice: seasons[0]?.childPrice || 0,
      freeChildren: free(data.freeChildren), freeInfants: free(data.freeInfants), infantPrice: data.infantPrice === null || data.infantPrice === undefined || data.infantPrice === "" ? null : amount(data.infantPrice),
      images: [], status: "draft",
    });
  } catch (error) {
    if (error instanceof Error && error.constructor === Error) return fail(error.message, 502);
    return handleError(error);
  }
}

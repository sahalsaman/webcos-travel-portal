import { handleError, ok, fail } from "@/lib/api";
import { searchBenzyFlights } from "@/lib/benzy-flight";
import { getBusiness } from "@/lib/business";

export async function POST(request: Request) {
  try {
    await getBusiness();
    const body = await request.json();
    if (!body?.Trips) return fail("Flight search payload is required", 422);
    return ok(await searchBenzyFlights(body));
  } catch (error) { if (error instanceof Error) return fail(error.message, 502); return handleError(error); }
}

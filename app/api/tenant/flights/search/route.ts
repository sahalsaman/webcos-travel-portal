import { handleError, ok, fail, requireApiRole } from "@/lib/api";
import { searchBenzyFlights } from "@/lib/benzy-flight";
export async function POST(request: Request) { try { await requireApiRole(["tenant", "tenant_employee"]); const body = await request.json(); if (!body?.Trips) return fail("Flight search payload is required", 422); return ok(await searchBenzyFlights(body)); } catch (error) { return handleError(error); } }

import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { auth } from "@/auth";
import { hasTenantPortalPageAccess, type Role, type TenantPortalPageKey } from "@/lib/constants";
import { headers } from "next/headers";
import { tenantModel } from "@/lib/tenant-db";
import Employee from "@/models/Employee";

export function ok<T>(data: T, status = 200) {
  return NextResponse.json({ success: true, data }, { status });
}

export function fail(message: string, status = 400, extra?: object) {
  return NextResponse.json({ success: false, message, ...extra }, { status });
}

function fieldLabel(path: PropertyKey[]) {
  const key = path.filter((part) => typeof part !== "number").at(-1);
  if (key === undefined) return "Form";
  return String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replaceAll("_", " ")
    .replace(/^./, (letter) => letter.toUpperCase());
}

/** Convert validation issues into a message that legacy form handlers can display. */
export function validationErrorMessage(err: ZodError) {
  const messages = err.issues.map((issue) => `${fieldLabel(issue.path)}: ${issue.message}`);
  return [...new Set(messages)].slice(0, 3).join(" · ") || "Please check the highlighted fields";
}

/** Normalise thrown errors (Zod, Mongo duplicate keys, generic) to a response. */
export function handleError(err: unknown) {
  // requireApiRole throws a ready-made Response — pass it straight through.
  if (err instanceof Response) return err;
  if (err instanceof ZodError) {
    return fail(validationErrorMessage(err), 422, {
      errors: err.flatten().fieldErrors,
      formErrors: err.flatten().formErrors,
    });
  }
  if (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: number }).code === 11000
  ) {
    return fail("A record with these details already exists", 409);
  }
  console.error("[api] unhandled error:", err);
  // Development only: show the cause so it can be fixed without the server log.
  return fail("Something went wrong. Please try again.", 500, process.env.NODE_ENV === "development" ? { debug: err instanceof Error ? err.message : String(err) } : undefined);
}

/** Resolve the current session user inside a route handler, or null. */
export async function currentUser() {
  const session = await auth();
  return (session?.user as { id: string; role: Role } | undefined) ?? null;
}

/** Throws a 401/403 Response if the user is missing or lacks a role. */
export async function requireApiRole(roles?: readonly string[]) {
  const user = await currentUser();
  if (!user) throw fail("Authentication required", 401);
  const actualRole = String(user.role);
  if (roles && !roles.includes(actualRole)) throw fail("Forbidden", 403);
  if (actualRole === "tenant_employee" && roles?.includes("tenant_employee")) {
    const pathname = (await headers()).get("x-portal-pathname") ?? "";
    const page = tenantApiPage(pathname);
    if (!page) throw fail("Forbidden", 403);
    const employee = await (await tenantModel(Employee)).findOne({ user: user.id, status: "active", portalAccess: true })
      .select("portalPages").lean<{ portalPages?: TenantPortalPageKey[] }>();
    if (!employee || !hasTenantPortalPageAccess(employee.portalPages ?? [], page)) throw fail("Forbidden", 403);
  }
  return user;
}

/** Maps server endpoints to the same module permissions used by the tenant UI. */
function tenantApiPage(pathname: string): TenantPortalPageKey | null {
  const path = pathname.replace(/^\/api\/(tenant\/)?/, "");
  if (/^(employees|attendance|leaves|payroll|performance|hr-tasks)/.test(path)) return "hrm";
  if (/^bookings/.test(path)) return "lmsBookings";
  if (/^activity-bookings/.test(path)) return "lmsActivityBookings";
  if (/^leads/.test(path)) return "lmsLeads";
  if (/^quotations/.test(path)) return "lmsQuotations";
  if (/^flights/.test(path)) return "lmsFlightBookings";
  if (/^flight-bookings/.test(path)) return "lmsFlightBookings";
  if (/^tickets/.test(path)) return "lmsTickets";
  if (/^visas/.test(path)) return "lmsVisas";
  if (/^hotel-reservations/.test(path)) return "lmsHotels";
  if (/^(destinations|activities|activity-types|inventory-assets|packages|trips)/.test(path)) return "inventory";
  if (/^(suppliers|partners|travelers)/.test(path)) return "users";
  if (/^(expenses|invoices)/.test(path)) return "finance";
  if (/^reputation/.test(path)) return "reputation";
  if (/^campaigns/.test(path)) return "campaigns";
  if (/^site-domain/.test(path)) return "site";
  if (/^(settings|profile|business|integrations|uploads|ai)/.test(path)) return "settings";
  return null;
}

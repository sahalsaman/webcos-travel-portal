import { cache } from "react";
import { tenantModel } from "@/lib/tenant-db";
import { getBusiness } from "@/lib/business";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { connectDB } from "@/lib/db";
import { TENANT_PORTAL_PAGES, hasTenantPortalPageAccess, tenantPortalPageKeyForPath, type TenantPortalPageKey, type Role } from "@/lib/constants";
import Employee from "@/models/Employee";

export interface SessionUser {
  id: string;
  name?: string | null;
  email?: string | null;
  image?: string | null;
  role: Role;
  businessId?: string;
  partnerSlug?: string;
}

export async function getCurrentUser(): Promise<SessionUser | null> {
  const session = await auth();
  return (session?.user as SessionUser) ?? null;
}

/** Redirect to /login if not signed in. */
export async function requireUser(callbackUrl?: string): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    redirect(
      callbackUrl ? `/login?callbackUrl=${encodeURIComponent(callbackUrl)}` : "/login",
    );
  }
  return user;
}

/** Where a signed-in user belongs on this portal. Never "/" for non-tenant roles,
 * otherwise the tenant layout would redirect to itself in a loop. */
export function portalHomeFor(role?: string) {
  if (role === "admin") return "/admin";
  if (role === "tenant" || role === "tenant_employee") return "/";
  return "/login";
}

/** Redirect to the user's own home if they lack one of the allowed roles. */
export async function requireRole(roles: readonly string[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect(portalHomeFor(user.role));
  return user;
}


/** Cached per request so the tenant layout and its pages share one check. */
export const requireTenantPortalAccess = cache(async () => {
  const user = await requireRole(["tenant", "tenant_employee"]);
  // The host (e.g. bare localhost:3001, the platform host) may not belong to
  // any agency. Fail to the login page instead of rendering a broken dashboard.
  const business = await getBusiness().catch(() => null);
  if (!business) redirect("/login");
  if (user.role === "tenant") {
    return {
      user,
      accessPages: TENANT_PORTAL_PAGES.map((page) => page.key),
    };
  }

  await connectDB();
  const employee = await (await tenantModel(Employee)).findOne({
    user: user.id,
    status: "active",
    portalAccess: true,
  })
    .select("portalPages designation")
    .lean<{ portalPages?: TenantPortalPageKey[]; designation?: string }>();

  const accessPages = employee?.portalPages ?? [];
  if (!employee || accessPages.length === 0) redirect("/");

  const pathname = (await headers()).get("x-portal-pathname") ?? "/";
  const currentPage = tenantPortalPageKeyForPath(pathname);
  if (!hasTenantPortalPageAccess(accessPages, currentPage)) {
    const firstPage = TENANT_PORTAL_PAGES.find((page) => hasTenantPortalPageAccess(accessPages, page.key));
    redirect(firstPage?.href ?? "/");
  }

  return { user, accessPages, designation: employee.designation };
});

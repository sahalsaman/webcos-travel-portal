"use client";

import {
  LayoutDashboard,
  CalendarCheck,
  Users,
  Settings,
  FileBarChart,
  Wallet,
  Link2,
  Compass,
  Heart,
  UserCircle,
  ShoppingBag,
  Megaphone,
  ContactRound,
  Boxes,
  Star,
  BriefcaseBusiness,
  Stars,
  Plane,
  Globe,
  BellRing,
} from "lucide-react";
import { DashboardShell, type NavItem } from "@/components/shell";
import { hasTenantPortalPageAccess, type TenantPortalPageKey } from "@/lib/constants";

const NAVS: Record<string, { label: string; items: NavItem[] }> = {
  tenant: {
    label: "Tenant portal",
    items: [
      { href: "/", label: "Dashboard", icon: LayoutDashboard, accessKey: "dashboard" },
      { href: "/lms", label: "Bookings & LMS", icon: ContactRound, accessKey: "lms", children: [
        { href: "/lms/bookings", label: "Package Bookings", icon: CalendarCheck, accessKey: "lmsBookings" },
        { href: "/lms/activity-bookings", label: "Activity Bookings", icon: CalendarCheck, accessKey: "lmsActivityBookings" },
        { href: "/lms/leads", label: "Leads", icon: ContactRound, accessKey: "lmsLeads" },
        { href: "/lms/quotations", label: "Quotations", icon: FileBarChart, accessKey: "lmsQuotations" },
        { href: "/lms/flight-bookings", label: "Flight Bookings", icon: Plane, accessKey: "lmsFlightBookings" },
        { href: "/lms/tickets", label: "Tickets", icon: CalendarCheck, accessKey: "lmsTickets" },
        { href: "/lms/hotels", label: "Hotel Reservations", icon: CalendarCheck, accessKey: "lmsHotels" },
        { href: "/lms/visas", label: "Visa Tracking", icon: CalendarCheck, accessKey: "lmsVisas" },
      ] },
      { href: "/users", label: "Users", icon: Users, accessKey: "users", children: [
        { href: "/users/customers", label: "Customers", icon: Users, accessKey: "usersCustomers" },
        { href: "/users/partners", label: "Partners", icon: Users, accessKey: "usersPartners" },
        { href: "/users/suppliers", label: "Suppliers", icon: Users, accessKey: "usersSuppliers" },
      ] },
      { href: "/inventory", label: "Inventory", icon: Boxes, accessKey: "inventory", children: [
        { href: "/inventory/packages", label: "Packages", icon: Boxes, accessKey: "inventoryPackages" },
        { href: "/inventory/destinations", label: "Destinations", icon: Compass, accessKey: "inventoryDestinations" },
        { href: "/inventory/activities", label: "Activities", icon: Star, accessKey: "inventoryActivities" },
        { href: "/inventory/hotels", label: "Hotels", icon: CalendarCheck, accessKey: "inventoryHotels" },
        { href: "/inventory/vehicles", label: "Transportation", icon: CalendarCheck, accessKey: "inventoryVehicles" },
      ] },
      { href: "/hrm", label: "HRM", icon: BriefcaseBusiness, accessKey: "hrm", children: [
        { href: "/hrm", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/hrm/tasks", label: "Tasks", icon: CalendarCheck },
        { href: "/hrm/attendance", label: "Attendance", icon: CalendarCheck },
        { href: "/hrm/leaves", label: "Leave", icon: CalendarCheck },
        { href: "/hrm/payroll", label: "Payroll", icon: Wallet },
        { href: "/hrm/employees", label: "Employees", icon: Users },
      ] },
      { href: "/finance", label: "Finance", icon: Wallet, accessKey: "finance", children: [
        { href: "/finance", label: "Overview", icon: LayoutDashboard, exact: true },
        { href: "/finance/earnings", label: "Earnings", icon: Wallet },
        { href: "/finance/expenses", label: "Expenses", icon: Wallet },
        { href: "/finance/invoices", label: "Invoices", icon: FileBarChart },
      ] },
      { href: "/reputation", label: "ORM", icon: Star, accessKey: "reputation" },
      { href: "/reports", label: "Reports", icon: FileBarChart, accessKey: "reports" },
      { href: "/campaigns", label: "Marketing Campaigns", icon: Megaphone, accessKey: "campaigns" },
      { href: "/settings", label: "Settings", icon: Settings, accessKey: "settings" },
      { href: "/site", label: "Site", icon: Globe, accessKey: "site" },
      { href: "/admin-reminder", label: "Admin Reminder", icon: BellRing, accessKey: "adminReminder" },
    ],
  },

};

export function RoleShell({
  role,
  user,
  children,
  accessPages,
  featureAccess,
}: {
  role: "tenant" | "tenant_employee" | "tenant_partner" | "tenant_traveler";
  user: { name?: string | null; email?: string | null; image?: string | null };
  children: React.ReactNode;
  accessPages?: TenantPortalPageKey[];
  featureAccess?: Record<string, boolean | undefined>;
}) {
  const cfg = role === "tenant_employee" ? NAVS.tenant : NAVS[role];
  const allowed = accessPages ?? null;
  const featureKeyForNav: Record<string, string> = { dashboard: "dashboard", ai: "AiAssistant", lms: "bookingsLms", users: "bookingsLms", inventory: "Inventory", hrm: "hrm", finance: "finance", reputation: "orm", reports: "reports", campaigns: "marketingCampaigns", settings: "settings", site: "site", adminReminder: "adminReminder" };
  const featureItems = featureAccess ? cfg.items.filter((item) => !item.accessKey || featureAccess[featureKeyForNav[item.accessKey]] !== false) : cfg.items;
  const canAccess = (key?: string) => !allowed || !key || hasTenantPortalPageAccess(allowed, key as TenantPortalPageKey);
  const items = featureItems.flatMap((item) => {
    if (!item.children) return canAccess(item.accessKey) ? [item] : [];
    const children = canAccess(item.accessKey) ? item.children : item.children.filter((child) => canAccess(child.accessKey));
    return children.length ? [{ ...item, children }] : [];
  });

  return (
    <DashboardShell nav={items} user={user}>
      {children}
    </DashboardShell>
  );
}

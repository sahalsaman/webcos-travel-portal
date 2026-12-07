"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Select } from "@/components/select";
import { Textarea } from "@/components/textarea";
import { PhoneNumberField } from "@/components/phone-number-field";
import { EMPLOYEE_STATUSES, suggestedEmployeePortalPages, type TenantPortalPageKey } from "@/lib/constants";
import type { EmployeeDTO } from "@/types";

function toDateInput(value?: string) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}

function RequiredMark() {
  return <span className="text-destructive">*</span>;
}

const ACCESS_GROUPS: Array<{ key: TenantPortalPageKey; label: string; children: Array<{ key: TenantPortalPageKey; label: string }> }> = [
  { key: "lms", label: "Bookings & LMS", children: [{ key: "lmsBookings", label: "Bookings" }, { key: "lmsActivityBookings", label: "Activity bookings" }, { key: "lmsLeads", label: "Leads" }, { key: "lmsQuotations", label: "Quotations" }, { key: "lmsFlightBookings", label: "Flight bookings" }, { key: "lmsTickets", label: "Tickets" }, { key: "lmsHotels", label: "Hotel reservations" }, { key: "lmsVisas", label: "Visa tracking" }] },
  { key: "users", label: "Users", children: [{ key: "usersCustomers", label: "Customers" }, { key: "usersPartners", label: "Partners" }, { key: "usersSuppliers", label: "Suppliers" }] },
  { key: "inventory", label: "Inventory", children: [{ key: "inventoryPackages", label: "Packages" }, { key: "inventoryDestinations", label: "Destinations" }, { key: "inventoryActivities", label: "Activities" }, { key: "inventoryHotels", label: "Hotels" }, { key: "inventoryVehicles", label: "Transportation" }] },
];
const DIRECT_PAGES: Array<{ key: TenantPortalPageKey; label: string }> = [{ key: "dashboard", label: "Dashboard" }, { key: "hrm", label: "HRM" }, { key: "finance", label: "Finance" }, { key: "reputation", label: "ORM" }, { key: "reports", label: "Reports" }, { key: "campaigns", label: "Marketing campaigns" }, { key: "site", label: "Site" }, { key: "adminReminder", label: "Admin Reminder" }, { key: "settings", label: "Settings" }];

export function EmployeeForm({ employee, onSaved, onCancel }: { employee?: EmployeeDTO; onSaved?: () => void; onCancel?: () => void }) {
  const router = useRouter();
  const editing = Boolean(employee);
  const [loading, setLoading] = useState(false);
  const [form, setForm] = useState({
    name: employee?.name ?? "",
    email: employee?.email ?? "",
    phone: employee?.phone ?? "",
    designation: employee?.designation ?? "",
    department: employee?.department ?? "Operations",
    status: employee?.status ?? "active",
    salary: employee?.salary ?? 0,
    joinedAt: toDateInput(employee?.joinedAt),
    portalAccess: Boolean(employee?.portalAccess),
    portalPassword: "",
    portalPages: employee?.portalPages ?? ["dashboard" as TenantPortalPageKey],
    hrAccess: employee?.hrAccess ?? "self" as "self" | "manage",
    notes: employee?.notes ?? "",
  });

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function onDesignationBlur() {
    if (!form.portalAccess || employee?.portalPages?.length) return;
    set("portalPages", suggestedEmployeePortalPages(form.designation) as TenantPortalPageKey[]);
  }

  function togglePage(page: TenantPortalPageKey) {
    setForm((current) => {
      const pages = new Set(current.portalPages);
      if (pages.has(page)) pages.delete(page);
      else pages.add(page);
      return { ...current, portalPages: [...pages] as TenantPortalPageKey[] };
    });
  }

  function toggleGroup(page: TenantPortalPageKey) {
    setForm((current) => ({ ...current, portalPages: current.portalPages.includes(page) ? current.portalPages.filter((item) => item !== page) : [...current.portalPages, page] }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.portalAccess && form.portalPages.length === 0) {
      toast.error("Select at least one portal page");
      return;
    }
    if (form.portalAccess && !editing && form.portalPassword.length < 6) {
      toast.error("Portal password must be at least 6 characters");
      return;
    }
    if (form.portalPassword && form.portalPassword.length < 6) {
      toast.error("Portal password must be at least 6 characters");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(editing ? `/api/tenant/employees/${employee!._id}` : "/api/tenant/employees", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          salary: Number(form.salary) || 0,
          portalPages: form.portalAccess ? form.portalPages : [],
          portalPassword: form.portalPassword || undefined,
        }),
      });
      const raw = await res.text();
      const data = raw ? (() => { try { return JSON.parse(raw) as { success?: boolean; message?: string; errors?: Record<string, string[]> }; } catch { throw new Error(`Employee service returned an unexpected ${res.status === 404 ? "not-found page" : "response"}. Please refresh and try again.`); } })() : {};
      const firstError = data.errors ? Object.values(data.errors).flat().filter(Boolean)[0] : null;
      if (!res.ok || !data.success) throw new Error(String(firstError || data.message || "Save failed"));
      toast.success(editing ? "Employee updated" : "Employee added");
      if (onSaved) onSaved();
      else router.push("/hrm/employees");
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <div className="grid items-start gap-x-4 gap-y-5 sm:grid-cols-2">
          <div>
            <Label className="mb-1.5 block">Name <RequiredMark /></Label>
            <Input value={form.name} onChange={(e) => set("name", e.target.value)} required />
          </div>
          <div>
            <Label className="mb-1.5 block">Email <RequiredMark /></Label>
            <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} required />
          </div>
          <PhoneNumberField label="Phone" value={form.phone} onValueChange={(phone) => set("phone", phone)} />
          <div>
            <Label className="mb-1.5 block">Designation <RequiredMark /></Label>
            <Input value={form.designation} onChange={(e) => set("designation", e.target.value)} onBlur={onDesignationBlur} required />
          </div>
          <div>
            <Label className="mb-1.5 block">Department</Label>
            <Input value={form.department} onChange={(e) => set("department", e.target.value)} />
          </div>
          <div>
            <Label className="mb-1.5 block">Status</Label>
            <Select value={form.status} onChange={(e) => set("status", e.target.value as typeof form.status)}>
              {EMPLOYEE_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </Select>
          </div>
          <div>
            <Label className="mb-1.5 block">Monthly salary</Label>
            <Input type="number" min={0} value={form.salary} onChange={(e) => set("salary", Number(e.target.value))} />
          </div>
          <div>
            <Label className="mb-1.5 block">Joined date</Label>
            <Input type="date" value={form.joinedAt} onChange={(e) => set("joinedAt", e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <Label className="mb-1.5 flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.portalAccess}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setForm((current) => ({
                    ...current,
                    portalAccess: checked,
                    portalPages: checked && current.portalPages.length === 0
                      ? suggestedEmployeePortalPages(current.designation) as TenantPortalPageKey[]
                      : current.portalPages,
                  }));
                }}
                className="size-4 rounded border-input"
              />
              Portal access
            </Label>
            <p className="text-xs text-muted-foreground">Allow this employee to log in and open selected tenant portal pages.</p>
          </div>

          {form.portalAccess ? (
            <>
              <div className="sm:col-span-2">
                <Label className="mb-1.5 block">HR data access</Label>
                <Select value={form.hrAccess} onChange={(e) => set("hrAccess", e.target.value as "self" | "manage")}>
                  <option value="self">Own employee data only</option>
                  <option value="manage">HR — all employees</option>
                </Select>
                <p className="mt-1 text-xs text-muted-foreground">Use “HR — all employees” only for HR managers. Sales executives and other staff should use own data only.</p>
              </div>
              <div className="sm:col-span-2">
                <Label className="mb-1.5 block">Portal password {!editing ? <RequiredMark /> : null}</Label>
                <Input
                  type="password"
                  value={form.portalPassword}
                  onChange={(e) => set("portalPassword", e.target.value)}
                  placeholder={editing ? "Leave blank to keep current password" : "Minimum 6 characters"}
                  minLength={form.portalPassword ? 6 : undefined}
                  required={!editing}
                />
              </div>
              <div className="sm:col-span-2">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <Label>Page access <RequiredMark /></Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => set("portalPages", suggestedEmployeePortalPages(form.designation) as TenantPortalPageKey[])}
                  >
                    Suggest from designation
                  </Button>
                </div>
                <div className="space-y-3">
                  {ACCESS_GROUPS.map((group) => {
                    const parentSelected = form.portalPages.includes(group.key);
                    const selectedChildren = group.children.filter((page) => form.portalPages.includes(page.key)).length;
                    return <section key={group.key} className="rounded-lg border border-border p-3"><label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={parentSelected} onChange={() => toggleGroup(group.key)} className="size-4 rounded border-input" />{group.label}<span className="ml-auto text-xs font-normal text-muted-foreground">{parentSelected ? "All access" : `${selectedChildren}/${group.children.length} selected`}</span></label><p className="mt-1 text-xs text-muted-foreground">Enable the module for all pages, or select individual pages below.</p><div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{group.children.map((page) => <label key={page.key} className="flex items-center gap-2 rounded-md border border-border p-2.5 text-sm"><input type="checkbox" checked={parentSelected || form.portalPages.includes(page.key)} disabled={parentSelected} onChange={() => togglePage(page.key)} className="size-4 rounded border-input" />{page.label}</label>)}</div></section>;
                  })}
                  <div className="grid gap-2 sm:grid-cols-3">{DIRECT_PAGES.map((page) => <label key={page.key} className="flex items-center gap-2 rounded-md border border-border p-3 text-sm"><input type="checkbox" checked={form.portalPages.includes(page.key)} onChange={() => togglePage(page.key)} className="size-4 rounded border-input" />{page.label}</label>)}</div>
                </div>
              </div>
            </>
          ) : null}

          <div className="sm:col-span-2">
            <Label className="mb-1.5 block">Notes</Label>
            <Textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} className="min-h-24" />
          </div>
      </div>
      <div className="sticky bottom-0 z-10 -mx-5 -mb-5 flex flex-col-reverse gap-2 border-t border-border bg-background/95 px-5 py-4 backdrop-blur sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" className="w-full sm:w-auto" onClick={onCancel ?? (() => router.push("/settings?section=employees"))}>Cancel</Button>
        <Button type="submit" variant="gradient" className="w-full sm:w-auto" disabled={loading}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : null}
          {editing ? "Save employee" : "Add employee"}
        </Button>
      </div>
    </form>
  );
}

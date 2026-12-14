"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Eye, Loader2, Mail, MessageCircle, Pencil, X } from "lucide-react";
import { Button } from "@/components/button";
import { Label } from "@/components/label";
import { Select } from "@/components/select";
import { StatusBadge } from "@/components/status-badge";
import { TableRowActions } from "@/components/table-row-actions";
import { ACTIVITY_BOOKING_STATUSES, type ActivityBookingStatus } from "@/lib/constants";
import { formatDate, formatINR } from "@/lib/utils";
import type { ActivityBookingDTO } from "@/types";

/** wa.me needs digits only; a bare 10-digit number is treated as Indian. */
function waNumber(phone?: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 8 ? digits : null;
}

const label = (value: string) => value.replaceAll("_", " ");

/** View / Edit status / WhatsApp / Email menu for one activity booking row. */
export function ActivityBookingRowActions({ booking }: { booking: ActivityBookingDTO }) {
  const router = useRouter();
  const [viewing, setViewing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<ActivityBookingStatus>(booking.status);
  const [saving, setSaving] = useState(false);
  const activity = typeof booking.activity === "string" ? null : booking.activity;
  const title = activity?.title ?? "your activity";
  const phone = waNumber(booking.phone);
  const message = `Hello ${booking.name}, your booking ${booking.bookingNumber} for ${title} on ${formatDate(booking.activityDate)} is ${label(booking.status)}.`;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (status === booking.status) { setEditing(false); return; }
    setSaving(true);
    try {
      const response = await fetch(`/api/tenant/activity-bookings/${booking._id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
      const data = await response.json();
      if (!response.ok || !data.success) throw new Error(data.message || "Update failed");
      toast.success("Booking status updated");
      setEditing(false);
      router.refresh();
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const rows: Array<[string, React.ReactNode]> = [
    ["Activity", <>{title}{activity?.destination ? <span className="text-muted-foreground"> · {activity.destination}</span> : null}</>],
    ["Activity date", `${formatDate(booking.activityDate)}${booking.timeSlot ? ` · ${booking.timeSlot}` : ""}`],
    ["Guests", `${booking.adults} adult(s)${booking.children ? `, ${booking.children} child(ren)` : ""}`],
    ["Guest name", booking.name],
    ["Phone", booking.phone || "—"],
    ["Email", booking.email || "—"],
    ["Unit price", formatINR(booking.unitPrice)],
    ["Total", <strong key="total">{formatINR(booking.totalAmount)}</strong>],
    ["Booking status", <StatusBadge key="status" status={booking.status} />],
    ["Payment", <StatusBadge key="payment" status={booking.paymentStatus} />],
    ["Booked on", formatDate(booking.createdAt)],
  ];

  return (
    <>
      <TableRowActions label={`Actions for ${booking.bookingNumber}`} actions={[
        { key: "view", label: "View", icon: Eye, onClick: () => setViewing(true) },
        { key: "edit", label: "Edit status", icon: Pencil, onClick: () => { setStatus(booking.status); setEditing(true); } },
        { key: "whatsapp", label: "WhatsApp", icon: MessageCircle, disabled: !phone, onClick: () => { window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, "_blank", "noopener,noreferrer"); } },
        { key: "email", label: "Send Email", icon: Mail, disabled: !booking.email, onClick: () => { window.location.href = `mailto:${booking.email}?subject=${encodeURIComponent(`Booking ${booking.bookingNumber}`)}&body=${encodeURIComponent(message)}`; } },
      ]} />

      {viewing ? (
        <div className="fixed inset-0 z-[80] text-left">
          <button type="button" className="absolute inset-0 bg-black/45" onClick={() => setViewing(false)} aria-label="Close booking details" />
          <aside role="dialog" aria-modal="true" className="absolute right-0 top-0 flex h-full w-full max-w-lg flex-col border-l bg-background shadow-2xl">
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div><h2 className="text-lg font-bold">Activity booking</h2><p className="font-mono text-sm text-muted-foreground">{booking.bookingNumber}</p></div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setViewing(false)} aria-label="Close"><X className="size-5" /></Button>
            </div>
            <dl className="flex-1 divide-y overflow-y-auto px-5">
              {rows.map(([name, value]) => <div key={name} className="grid grid-cols-[140px_1fr] gap-3 py-3 text-sm"><dt className="text-muted-foreground">{name}</dt><dd className="font-medium">{value}</dd></div>)}
              {booking.notes ? <div className="py-3 text-sm"><dt className="mb-1 text-muted-foreground">Notes</dt><dd className="whitespace-pre-wrap">{booking.notes}</dd></div> : null}
            </dl>
            <div className="flex justify-end gap-2 border-t px-5 py-4">
              <Button type="button" variant="outline" onClick={() => setViewing(false)}>Close</Button>
              <Button type="button" onClick={() => { setViewing(false); setStatus(booking.status); setEditing(true); }}><Pencil className="size-4" />Edit status</Button>
            </div>
          </aside>
        </div>
      ) : null}

      {editing ? (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/35 p-4 text-left" onClick={() => setEditing(false)}>
          <form role="dialog" aria-modal="true" onSubmit={save} onClick={(event) => event.stopPropagation()} className="w-full max-w-md space-y-4 rounded-2xl bg-background p-6 shadow-2xl" aria-label={`Edit booking ${booking.bookingNumber}`}>
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold">Edit {booking.bookingNumber}</h2><p className="text-sm text-muted-foreground">{title} · {formatDate(booking.activityDate)}</p></div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEditing(false)} aria-label="Close"><X className="size-5" /></Button>
            </div>
            <div className="space-y-1.5"><Label>Booking status</Label><Select aria-label="Booking status" value={status} onChange={(event) => setStatus(event.target.value as ActivityBookingStatus)} className="h-10 w-full">{ACTIVITY_BOOKING_STATUSES.map((item) => <option key={item} value={item}>{label(item)}</option>)}</Select></div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(false)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : null}Save</Button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
ActivityBookingRowActions.displayName = "ActivityBookingRowActions";

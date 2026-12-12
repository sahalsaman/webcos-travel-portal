"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CalendarClock, Eye, Loader2, MessageCircle, Pencil, Plane, RefreshCw, UserRound, X } from "lucide-react";
import { toast } from "sonner";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/button";
import { Card, CardContent } from "@/components/card";
import { Select } from "@/components/select";
import { Label } from "@/components/label";
import { TableRowActions } from "@/components/table-row-actions";
import { FLIGHT_PAYMENT_STATUSES, FLIGHT_SUPPLIER_STATUSES, flightStatusLabel } from "@/lib/flight-booking-statuses";
import type { FlightTicket } from "@/lib/flight-ticket";
import { formatDate, formatINR } from "@/lib/utils";

export type FlightBookingView = {
  id: string; transactionId: number; tui: string; groupId: string | null; amount: number; currency: string; status: string; paymentStatus: string;
  razorpayPaymentId: string | null; supplierPaymentError: string | null; createdAt: string;
  contact: { name: string; email: string; mobile: string; address: string };
  travellers: Array<{ name: string; type: string; gender: string; dob: string; nationality: string; passportNo: string; passportExpiry: string }>;
  ticket: FlightTicket | null;
  statusLog: Array<{ at: string; by: string; field: string; from: string; to: string }>;
  cancellation: { status: string; message: string; refundAmount: number | null; requestedBy: string; requestedAt: string } | null;
  refTransactionId: number | null;
  reissuedToTransactionId: number | null;
};
type AfterSales = { canCancel: boolean; canReissue: boolean; autoCancel: boolean; autoRefund?: boolean; reason: string };

const ptc: Record<string, string> = { ADT: "Adult", CHD: "Child", INF: "Infant" };
const clock = (value: string) => (value ? new Date(value.slice(0, 19)).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: true }) : "—");
const tone = (value: string) => /confirmed|^paid$|submitted/.test(value) ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : /fail|cancel|refund/.test(value) ? "bg-red-50 text-red-700 ring-red-200" : "bg-amber-50 text-amber-700 ring-amber-200";
const route = (ticket: FlightTicket | null) => ticket?.journeys.map((journey) => `${journey.from} → ${journey.to}`).join(", ") || "—";

export function FlightBookingsTable({ bookings, siteUrl }: { bookings: FlightBookingView[]; siteUrl: string }) {
  const router = useRouter();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ status: "", paymentStatus: "" });
  const [saving, setSaving] = useState(false);
  const [cancelFor, setCancelFor] = useState<FlightBookingView | null>(null);
  const [cancelInfo, setCancelInfo] = useState<{ loading: boolean; options?: AfterSales; error?: string }>({ loading: false });
  const [remarks, setRemarks] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const selected = bookings.find((booking) => booking.id === selectedId) || null;
  const editing = bookings.find((booking) => booking.id === editingId) || null;

  function openEdit(booking: FlightBookingView) {
    setForm({ status: booking.status, paymentStatus: booking.paymentStatus });
    setEditingId(booking.id);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const body: Record<string, string> = {};
    if (form.status !== editing.status) body.status = form.status;
    if (form.paymentStatus !== editing.paymentStatus) body.paymentStatus = form.paymentStatus;
    if (!Object.keys(body).length) { setEditingId(null); return; }
    setSaving(true);
    try {
      const response = await fetch(`/api/tenant/flight-bookings/${editing.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success) throw new Error(payload?.message || "Could not update the status");
      toast.success(`Itinerary ${editing.transactionId} updated`);
      setEditingId(null);
      router.refresh();
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : "Could not update the status"); }
    finally { setSaving(false); }
  }

  async function refresh(booking: FlightBookingView) {
    const response = await fetch(`/api/tenant/flight-bookings/${booking.id}/refresh`, { method: "POST" });
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success) throw new Error(payload?.message || "Could not refresh from the airline");
    toast.success(`Itinerary ${booking.transactionId}: ${flightStatusLabel(payload.data?.status, FLIGHT_SUPPLIER_STATUSES)} · ${flightStatusLabel(payload.data?.paymentStatus, FLIGHT_PAYMENT_STATUSES)}`);
    router.refresh();
  }

  async function afterSales(booking: FlightBookingView): Promise<AfterSales> {
    const response = await fetch(`/api/tenant/flight-bookings/${booking.id}/after-sales`);
    const payload = await response.json().catch(() => null);
    if (!response.ok || !payload?.success) throw new Error(payload?.message || "Could not reach the airline system");
    return payload.data as AfterSales;
  }

  // Cancel: read the live options first so the popup says whether the airline cancels at once or on request.
  async function openCancel(booking: FlightBookingView) {
    setCancelFor(booking); setRemarks(""); setCancelInfo({ loading: true });
    try { setCancelInfo({ loading: false, options: await afterSales(booking) }); }
    catch (reason) { setCancelInfo({ loading: false, error: reason instanceof Error ? reason.message : "Could not reach the airline system" }); }
  }

  async function confirmCancel() {
    if (!cancelFor) return;
    setCancelling(true);
    try {
      const response = await fetch(`/api/tenant/flight-bookings/${cancelFor.id}/cancel`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ remarks }) });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success) throw new Error(payload?.message || "Cancellation failed");
      const results = (payload.data?.results || []) as Array<{ status: string; message?: string }>;
      if (results.some((item) => item.status === "failed")) toast.error(results.find((item) => item.status === "failed")?.message || "The airline could not cancel this booking");
      else if (results.some((item) => item.status === "cancelled")) toast.success(`Itinerary ${cancelFor.transactionId} cancelled. Refund the customer once Benzy confirms the refund.`);
      else toast.success(`Cancellation requested for ${cancelFor.transactionId}. Benzy completes it shortly; refresh to see the result.`);
      setCancelFor(null);
      router.refresh();
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : "Cancellation failed"); }
    finally { setCancelling(false); }
  }

  // Reissue (date change) runs on the website with the booking's capability link, like the e-ticket page.
  async function reissue(booking: FlightBookingView) {
    // Open the tab inside the click (an async gap makes browsers block it) and
    // show a loader there while the airline is checked.
    const tab = window.open("", "_blank");
    if (tab) tab.document.write(`<!doctype html><title>Checking…</title><body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;color:#475569"><p>Checking date-change options with the airline…</p></body>`);
    const loading = toast.loading(`Checking date-change options for ${booking.transactionId}…`);
    try {
      const options = await afterSales(booking);
      if (!options.canReissue) throw new Error(options.reason || "Online date change is not available for this airline.");
      const url = new URL(`/flights/reissue?transactionId=${booking.transactionId}&tui=${encodeURIComponent(booking.tui)}`, siteUrl).toString();
      if (tab) { tab.opener = null; tab.location.replace(url); } else window.location.assign(url);
      toast.dismiss(loading);
    } catch (reason) {
      tab?.close();
      toast.error(reason instanceof Error ? reason.message : "Could not check the airline", { id: loading });
    }
  }

  // Booking summary for the traveller on WhatsApp, with the public e-ticket link.
  function whatsapp(booking: FlightBookingView) {
    const phone = booking.contact.mobile.replace(/\D/g, "");
    const lines = [
      `Hello ${booking.contact.name || "traveller"},`,
      "",
      `Your flight booking ${booking.transactionId}: ${route(booking.ticket)}`,
      ...(booking.ticket?.journeys || []).flatMap((journey) => journey.segments.map((segment) => `${segment.airline} ${segment.flightNo} · ${clock(segment.departure)} ${segment.from} → ${segment.to}${segment.pnr ? ` · PNR ${segment.pnr}` : ""}`)),
      `Status: ${flightStatusLabel(booking.status, FLIGHT_SUPPLIER_STATUSES)}`,
      `Amount: ${formatINR(booking.amount)}`,
      ...(booking.tui ? ["", `E-ticket: ${new URL(`/flights/booking-status?transactionId=${booking.transactionId}&tui=${encodeURIComponent(booking.tui)}`, siteUrl)}`] : []),
    ];
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`, "_blank", "noopener,noreferrer");
  }

  const pill = (value: string, list: ReadonlyArray<readonly [string, string]>) => <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${tone(value)}`}>{flightStatusLabel(value, list)}</span>;
  const options = (list: ReadonlyArray<readonly [string, string]>, current: string) => <>
    {list.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    {list.some(([value]) => value === current) ? null : <option value={current}>{current.replaceAll("_", " ")}</option>}
  </>;

  return (
    <>
      <Card>
        <CardContent className="overflow-x-auto p-0">
          <DataTable
            columns={[{ key: "itinerary", header: "Itinerary" }, { key: "route", header: "Flights" }, { key: "traveller", header: "Traveller" }, { key: "amount", header: "Amount" }, { key: "supplier", header: "Supplier status" }, { key: "payment", header: "Payment status" }, { key: "created", header: "Created" }, { key: "actions", header: "Action", actionMenu: true }]}
            rows={bookings.map((booking) => ({
              id: booking.id,
              cells: [
                <div key="id" className="p-4"><p className="font-mono text-xs">{booking.transactionId}</p>{booking.groupId ? <p className="text-xs text-muted-foreground">Multi-city {booking.groupId}</p> : null}</div>,
                <div key="route" className="p-4"><p className="font-medium">{route(booking.ticket)}</p><p className="text-xs text-muted-foreground">{booking.ticket?.journeys[0] ? clock(booking.ticket.journeys[0].departure) : ""}</p></div>,
                <div key="who" className="p-4"><p className="font-medium">{booking.contact.name || booking.travellers[0]?.name || "—"}</p><p className="text-xs text-muted-foreground">{booking.travellers.length} traveller(s)</p></div>,
                <div key="amount" className="p-4 font-semibold">{formatINR(booking.amount)}</div>,
                <div key="supplier" className="p-4">{pill(booking.status, FLIGHT_SUPPLIER_STATUSES)}</div>,
                <div key="payment" className="p-4">{pill(booking.paymentStatus, FLIGHT_PAYMENT_STATUSES)}</div>,
                <div key="date" className="p-4 text-muted-foreground">{booking.createdAt ? formatDate(booking.createdAt) : "—"}</div>,
                <TableRowActions key="actions" label={`Actions for itinerary ${booking.transactionId}`} actions={[
                  { key: "view", label: "View", icon: Eye, onClick: () => setSelectedId(booking.id) },
                  { key: "edit", label: "Edit", icon: Pencil, onClick: () => openEdit(booking) },
                  { key: "refresh", label: "Refresh airline status", icon: RefreshCw, disabled: !booking.tui, onClick: () => refresh(booking) },
                  { key: "reissue", label: "Reissue (change date)", icon: CalendarClock, hidden: booking.status !== "supplier_confirmed", onClick: () => { void reissue(booking); } },
                  { key: "cancel", label: "Cancel booking", icon: Ban, destructive: true, hidden: booking.status !== "supplier_confirmed", onClick: () => { void openCancel(booking); } },
                  { key: "whatsapp", label: "WhatsApp", icon: MessageCircle, disabled: !booking.contact.mobile, onClick: () => whatsapp(booking) },
                ]} />,
              ],
            }))}
          />
        </CardContent>
      </Card>

      {selected ? (
        <div className="fixed inset-0 z-50 bg-black/35" onClick={() => setSelectedId(null)}>
          <aside className="ml-auto flex h-full w-full max-w-2xl flex-col bg-background shadow-2xl" onClick={(event) => event.stopPropagation()} aria-label={`Flight booking ${selected.transactionId}`}>
            <div className="flex items-start justify-between gap-3 border-b border-border p-5">
              <div>
                <p className="text-xs uppercase tracking-wide text-muted-foreground">Itinerary {selected.transactionId}</p>
                <h2 className="text-xl font-semibold">{route(selected.ticket)}</h2>
                <p className="text-sm text-muted-foreground">Created {selected.createdAt ? formatDate(selected.createdAt) : "—"} · {formatINR(selected.amount)}</p>
              </div>
              <Button variant="ghost" size="icon" onClick={() => setSelectedId(null)} aria-label="Close"><X className="size-5" /></Button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              <section className="grid gap-4 rounded-xl border border-border p-4 sm:grid-cols-2">
                <div className="space-y-1.5"><p className="text-xs font-semibold text-muted-foreground">Supplier status</p>{pill(selected.status, FLIGHT_SUPPLIER_STATUSES)}</div>
                <div className="space-y-1.5"><p className="text-xs font-semibold text-muted-foreground">Payment status</p>{pill(selected.paymentStatus, FLIGHT_PAYMENT_STATUSES)}</div>
                <div className="text-xs text-muted-foreground sm:col-span-2">
                  {selected.razorpayPaymentId ? <p>Razorpay payment: <span className="font-mono">{selected.razorpayPaymentId}</span></p> : null}
                  {selected.supplierPaymentError ? <p className="text-red-600">Supplier error: {selected.supplierPaymentError}</p> : null}
                </div>
                {selected.cancellation ? <div className="rounded-lg bg-red-50 p-3 text-xs text-red-800 sm:col-span-2"><p className="font-semibold">Cancellation {selected.cancellation.status === "requested" ? "requested" : selected.cancellation.status}{selected.cancellation.requestedBy ? ` by ${selected.cancellation.requestedBy}` : ""}{selected.cancellation.requestedAt ? ` · ${formatDate(selected.cancellation.requestedAt)}` : ""}</p>{selected.cancellation.message ? <p>Airline: {selected.cancellation.message}</p> : null}<p>Refund: {selected.cancellation.refundAmount === null ? "awaiting Benzy" : `${formatINR(selected.cancellation.refundAmount)} from Benzy`}{selected.paymentStatus === "refund_pending" ? " · refund the customer in Razorpay, then set Payment status to Refunded" : ""}</p></div> : null}
                {selected.refTransactionId || selected.reissuedToTransactionId ? <p className="rounded-lg bg-sky-50 p-3 text-xs text-sky-800 sm:col-span-2">{selected.refTransactionId ? `Date change of itinerary ${selected.refTransactionId}.` : ""}{selected.reissuedToTransactionId ? ` Replaced by itinerary ${selected.reissuedToTransactionId} (date change).` : ""}</p> : null}
                <div className="sm:col-span-2"><Button size="sm" variant="outline" onClick={() => { setSelectedId(null); openEdit(selected); }}><Pencil className="size-4" />Edit status</Button></div>
              </section>

              <section className="space-y-3">
                <h3 className="flex items-center gap-2 font-semibold"><Plane className="size-4 text-primary" />Flight details</h3>
                {selected.ticket?.journeys.length ? selected.ticket.journeys.map((journey, index) => (
                  <div key={index} className="rounded-xl border border-border">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-secondary/30 px-4 py-2.5 text-sm">
                      <p className="font-semibold">{journey.label} · {journey.fromCity || journey.from} ({journey.from}) → {journey.toCity || journey.to} ({journey.to})</p>
                      <p className="text-xs text-muted-foreground">{journey.stops ? `${journey.stops} stop` : "Non stop"}</p>
                    </div>
                    <div className="divide-y divide-border">
                      {journey.segments.map((segment, segmentIndex) => (
                        <div key={segmentIndex} className="grid gap-2 px-4 py-3 text-sm sm:grid-cols-[1fr_1fr_auto]">
                          <div><p className="font-medium">{segment.airline} {segment.flightNo}</p><p className="text-xs text-muted-foreground">{[segment.cabin, segment.duration, segment.refundable].filter(Boolean).join(" · ")}</p></div>
                          <div className="text-xs"><p><b>{clock(segment.departure)}</b> {segment.from} {segment.fromAirport}{segment.departureTerminal ? `, T${segment.departureTerminal.replace(/^terminal\s*/i, "")}` : ""}</p><p><b>{clock(segment.arrival)}</b> {segment.to} {segment.toAirport}{segment.arrivalTerminal ? `, T${segment.arrivalTerminal.replace(/^terminal\s*/i, "")}` : ""}</p></div>
                          <div className="text-right text-xs"><p className="text-muted-foreground">PNR</p><p className="font-mono font-semibold">{segment.pnr || "pending"}</p></div>
                        </div>
                      ))}
                    </div>
                  </div>
                )) : <p className="text-sm text-muted-foreground">Flight details are not available for this itinerary.</p>}
              </section>

              <section className="space-y-3">
                <h3 className="flex items-center gap-2 font-semibold"><UserRound className="size-4 text-primary" />Traveller details</h3>
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full min-w-[560px] text-sm">
                    <thead className="bg-secondary/30 text-left text-xs text-muted-foreground"><tr><th className="px-3 py-2">Traveller</th><th className="px-3 py-2">Type</th><th className="px-3 py-2">Date of birth</th><th className="px-3 py-2">Baggage</th><th className="px-3 py-2">Ticket / add-ons</th></tr></thead>
                    <tbody className="divide-y divide-border">
                      {selected.travellers.map((person, index) => {
                        const fromTicket = selected.ticket?.passengers[index];
                        return (
                          <tr key={index}>
                            <td className="px-3 py-2"><p className="font-medium">{person.name}</p><p className="text-xs text-muted-foreground">{[person.gender === "M" ? "Male" : person.gender === "F" ? "Female" : "", person.nationality, person.passportNo ? `Passport ${person.passportNo}${person.passportExpiry ? ` (exp. ${person.passportExpiry})` : ""}` : ""].filter(Boolean).join(" · ")}</p></td>
                            <td className="px-3 py-2">{ptc[person.type] || person.type}</td>
                            <td className="px-3 py-2">{person.dob ? formatDate(person.dob) : "—"}</td>
                            <td className="px-3 py-2 text-xs">{fromTicket?.baggage || "—"}</td>
                            <td className="px-3 py-2 text-xs">{fromTicket?.tickets.length ? <p className="font-mono">{fromTicket.tickets.join(", ")}</p> : null}{fromTicket?.extras.map((extra) => <p key={extra}>+ {extra}</p>)}{!fromTicket?.tickets.length && !fromTicket?.extras.length ? "—" : null}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="rounded-xl border border-border p-4 text-sm">
                  <p className="text-xs font-semibold text-muted-foreground">Booking contact</p>
                  <p className="font-medium">{selected.contact.name || "—"}</p>
                  <p className="text-muted-foreground">{[selected.contact.mobile, selected.contact.email].filter(Boolean).join(" · ")}</p>
                  {selected.contact.address ? <p className="text-muted-foreground">{selected.contact.address}</p> : null}
                </div>
              </section>

              {selected.ticket ? (
                <section className="space-y-2 rounded-xl border border-border p-4 text-sm">
                  <h3 className="font-semibold">Price</h3>
                  <p className="flex justify-between"><span>Airline fare (incl. taxes)</span><span>{formatINR(selected.ticket.fare.airline)}</span></p>
                  {selected.ticket.fare.addonLines.map((line, index) => <p key={index} className="flex justify-between text-xs text-muted-foreground"><span>{line.label}</span><span>{formatINR(line.amount)}</span></p>)}
                  {selected.ticket.fare.addons ? <p className="flex justify-between"><span>Add-ons</span><span>{formatINR(selected.ticket.fare.addons)}</span></p> : null}
                  <p className="flex justify-between border-t border-border pt-2 font-semibold"><span>Total</span><span>{formatINR(selected.ticket.fare.total)}</span></p>
                </section>
              ) : null}

              {selected.statusLog.length ? (
                <section className="space-y-2">
                  <h3 className="font-semibold">Status changes</h3>
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {selected.statusLog.slice().reverse().map((entry, index) => <li key={index}>{entry.at ? formatDate(entry.at) : ""} · {entry.by || "Staff"} changed {entry.field === "status" ? "supplier" : "payment"} status from <b>{entry.from.replaceAll("_", " ")}</b> to <b>{entry.to.replaceAll("_", " ")}</b></li>)}
                  </ul>
                </section>
              ) : null}
            </div>
          </aside>
        </div>
      ) : null}

      {cancelFor ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onClick={() => !cancelling && setCancelFor(null)}>
          <div onClick={(event) => event.stopPropagation()} className="w-full max-w-md space-y-4 rounded-2xl bg-background p-6 shadow-2xl" role="dialog" aria-modal="true" aria-label={`Cancel itinerary ${cancelFor.transactionId}`}>
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold">Cancel itinerary {cancelFor.transactionId}</h2><p className="text-sm text-muted-foreground">{route(cancelFor.ticket)}{cancelFor.groupId ? " · all legs of this multi-city booking" : ""}</p></div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setCancelFor(null)} aria-label="Close" disabled={cancelling}><X className="size-5" /></Button>
            </div>
            {cancelInfo.loading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Checking with the airline…</p> : null}
            {cancelInfo.error ? <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{cancelInfo.error}</p> : null}
            {cancelInfo.options ? (cancelInfo.options.canCancel ? <>
              <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">{cancelInfo.options.autoCancel ? "This airline cancels instantly through Benzy." : "Benzy will register a cancellation request and complete it from its back office; the final status appears after a refresh."} Airline cancellation charges apply as per the fare rules. After cancellation Benzy refunds the airline refund (fare minus charges) to your Benzy wallet automatically. The customer&apos;s Razorpay payment is not refunded automatically: refund it once Benzy shows the refund amount.</p>
              <div className="space-y-1.5"><Label>Remarks (optional)</Label><textarea value={remarks} onChange={(event) => setRemarks(event.target.value)} maxLength={200} rows={2} className="w-full rounded-md border bg-background px-3 py-2 text-sm" placeholder="Reason for cancellation" /></div>
            </> : <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{cancelInfo.options.reason}</p>) : null}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCancelFor(null)} disabled={cancelling}>Keep booking</Button>
              <Button type="button" variant="destructive" disabled={cancelling || !cancelInfo.options?.canCancel} onClick={() => void confirmCancel()}>{cancelling ? <Loader2 className="size-4 animate-spin" /> : <Ban className="size-4" />}Cancel booking</Button>
            </div>
          </div>
        </div>
      ) : null}

      {editing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4" onClick={() => setEditingId(null)}>
          <form onSubmit={save} onClick={(event) => event.stopPropagation()} className="w-full max-w-md space-y-4 rounded-2xl bg-background p-6 shadow-2xl" aria-label={`Edit itinerary ${editing.transactionId}`}>
            <div className="flex items-start justify-between gap-3">
              <div><h2 className="text-lg font-semibold">Edit itinerary {editing.transactionId}</h2><p className="text-sm text-muted-foreground">{route(editing.ticket)}</p></div>
              <Button type="button" variant="ghost" size="icon" onClick={() => setEditingId(null)} aria-label="Close"><X className="size-5" /></Button>
            </div>
            <div className="space-y-1.5"><Label>Supplier status</Label><Select aria-label="Supplier status" value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })} className="h-10 w-full">{options(FLIGHT_SUPPLIER_STATUSES, editing.status)}</Select></div>
            <div className="space-y-1.5"><Label>Payment status</Label><Select aria-label="Payment status" value={form.paymentStatus} onChange={(event) => setForm({ ...form, paymentStatus: event.target.value })} className="h-10 w-full">{options(FLIGHT_PAYMENT_STATUSES, editing.paymentStatus)}</Select></div>
            <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-800">This only updates your records. It does not book, cancel or refund anything with the airline or Razorpay. The change is logged with your name.</p>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditingId(null)}>Cancel</Button>
              <Button type="submit" disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : null}Save</Button>
            </div>
          </form>
        </div>
      ) : null}
    </>
  );
}

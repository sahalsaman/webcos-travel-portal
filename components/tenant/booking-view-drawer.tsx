"use client";

import { useEffect, useState } from "react";
import { FileText, Loader2, Plane, Plus, ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Textarea } from "@/components/textarea";
import { StatusBadge } from "@/components/status-badge";
import { formatDate, formatINR } from "@/lib/utils";
import { basisUnit } from "@/lib/price-basis";
import type { TenantBookingRow } from "@/components/tenant/bookings-list";

type Answer = { hasDocument: boolean; documents?: Array<{ label: string; fileId: string; fileName: string }> } | null | undefined;
type VisaTracking = { _id: string; visaNumber: string; passportNumber: string; visaType: string; status: string; expectedAt?: string | null; notes?: string };

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex justify-between gap-4 py-1.5 text-sm"><span className="text-muted-foreground">{label}</span><span className="text-right font-medium">{children}</span></div>
);
const Section = ({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) => (
  <section className="rounded-xl border p-4"><div className="mb-2 flex items-center justify-between gap-2"><h3 className="font-semibold">{title}</h3>{action}</div>{children}</section>
);

/**
 * Side panel with everything about a package booking: package, dates,
 * travellers, contact, amounts, flights, each traveller's visa / permit answer
 * with the uploaded documents, and the visa trackings opened for it.
 */
export function BookingViewDrawer({ booking, onClose }: { booking: TenantBookingRow; onClose: () => void }) {
  const [visas, setVisas] = useState<VisaTracking[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const travellers = booking.travellerCompliance?.length ? booking.travellerCompliance : null;
  const [form, setForm] = useState({ applicant: travellers?.[0] ? (travellers[0].name ? `${travellers[0].label} · ${travellers[0].name}` : travellers[0].label) : "Lead traveller", passportNumber: "", visaType: "Tourist", expectedAt: "", notes: "" });
  const country = booking.trip?.country || "";
  const details = booking.travelerDetails;

  useEffect(() => {
    let active = true;
    fetch(`/api/tenant/visas?bookingNumber=${encodeURIComponent(booking.bookingNumber)}`).then((response) => response.json())
      .then((payload) => { if (active) setVisas(payload?.success ? payload.data : []); }).catch(() => { if (active) setVisas([]); });
    return () => { active = false; };
  }, [booking.bookingNumber]);

  async function addVisa(event: React.FormEvent) {
    event.preventDefault();
    const customerId = booking.traveler?._id;
    if (!customerId) return toast.error("This booking has no customer account to link the visa to.");
    setSaving(true);
    try {
      const response = await fetch("/api/tenant/visas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        customerId, passportNumber: form.passportNumber, destinationCountry: country || booking.trip?.destination || "", visaType: form.visaType,
        status: "documents_received", expectedAt: form.expectedAt, bookingNumber: booking.bookingNumber,
        notes: [`Applicant: ${form.applicant}`, form.notes].filter(Boolean).join(" · "),
      }) });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || "Could not add visa tracking");
      toast.success(`Visa tracking ${payload.data.visaNumber} added`);
      setVisas((current) => [{ _id: payload.data.id, visaNumber: payload.data.visaNumber, passportNumber: form.passportNumber.toUpperCase(), visaType: form.visaType, status: "documents_received", expectedAt: form.expectedAt || null, notes: `Applicant: ${form.applicant}` }, ...(current ?? [])]);
      setAdding(false);
      setForm((current) => ({ ...current, passportNumber: "", notes: "" }));
    } catch (reason) { toast.error(reason instanceof Error ? reason.message : "Could not add visa tracking"); }
    finally { setSaving(false); }
  }

  const documentRows: Array<{ label: string; name?: string; visa?: Answer; permit?: Answer }> = travellers ?? ((booking.travelCompliance?.visa || booking.travelCompliance?.permit) ? [{ label: "All travellers", visa: booking.travelCompliance?.visa, permit: booking.travelCompliance?.permit }] : []);
  const answer = (kind: string, value: Answer) => value ? (
    <div className="mt-1 text-sm">
      <span className={value.hasDocument ? "text-emerald-700" : "text-amber-700"}>{kind}: {value.hasDocument ? "already has it" : "needs it"}</span>
      {value.documents?.length ? <div className="mt-1.5 flex flex-wrap gap-2">{value.documents.map((document) => (
        <a key={document.fileId} target="_blank" rel="noreferrer" href={`/api/tenant/bookings/${booking._id}/documents/${encodeURIComponent(document.fileId)}`} className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs hover:bg-muted">
          <FileText className="size-3.5 text-primary" /><span className="font-medium">{document.label.split(": ").pop()}</span>
        </a>
      ))}</div> : null}
    </div>
  ) : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40" onClick={onClose}>
      <aside className="flex h-full w-full max-w-xl flex-col bg-background shadow-2xl" onClick={(event) => event.stopPropagation()} role="dialog" aria-label={`Booking ${booking.bookingNumber}`}>
        <div className="flex items-start justify-between gap-3 border-b p-5">
          <div>
            <p className="font-mono text-xs text-muted-foreground">{booking.bookingNumber}</p>
            <h2 className="text-lg font-semibold">{booking.trip?.title ?? "Package booking"}</h2>
            <div className="mt-1.5 flex flex-wrap gap-2"><StatusBadge status={booking.status} /><StatusBadge status={booking.paymentStatus} /></div>
          </div>
          <Button type="button" variant="ghost" size="icon" onClick={onClose} aria-label="Close"><X className="size-5" /></Button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {booking.status === "enquired" ? <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Enquired: some travellers need a visa / permit. Contact the customer, track the visa below, then convert this to a confirmed booking.{booking.wantsFlight ? " The customer also wants flights." : ""}</p> : null}

          <Section title="Trip">
            <Row label="Destination">{[booking.trip?.destination, country].filter(Boolean).join(", ") || "—"}</Row>
            <Row label="Travel dates">{booking.travelStartDate ? `${formatDate(booking.travelStartDate)} → ${formatDate(booking.travelEndDate || booking.travelStartDate)}` : "—"}</Row>
            <Row label="From">{details?.fromAirport || "—"}</Row>
            <Row label="Pickup location">{details?.departureCity || "—"}</Row>
            <Row label="Travellers">{booking.seats} ({[details?.adults ? `${details.adults} adult` : "", details?.childrenWithBed ? `${details.childrenWithBed} child with bed` : "", details?.childrenWithoutBed ? `${details.childrenWithoutBed} child without bed` : "", details?.infants ? `${details.infants} infant` : ""].filter(Boolean).join(", ") || "—"})</Row>
            <Row label="Booked on">{formatDate(booking.createdAt)}</Row>
            <Row label="Source">{booking.partner?.businessName ?? "Direct"}</Row>
          </Section>

          <Section title="Lead traveller">
            <Row label="Name">{details?.name || booking.traveler?.name || "—"}</Row>
            <Row label="Phone">{details?.phone || "—"}</Row>
            <Row label="Email">{details?.email || booking.traveler?.email || "—"}</Row>
            {details?.notes ? <p className="mt-2 rounded-lg bg-muted/50 p-2 text-sm">{details.notes}</p> : null}
          </Section>

          <Section title="Amount">
            <Row label="Package">{formatINR(booking.totalAmount)}</Row>
            {booking.extrasAmount ? <Row label="incl. hotel upgrades & add-ons">{formatINR(booking.extrasAmount)}</Row> : null}
            {booking.flightAmount ? <Row label="Flights">{formatINR(booking.flightAmount)}</Row> : null}
            {booking.flightAmount ? <Row label="Paid together">{formatINR(booking.totalAmount + booking.flightAmount)}</Row> : null}
            {booking.partner && booking.partnerEarnings ? <Row label="Partner commission">{formatINR(booking.partnerEarnings)}</Row> : null}
          </Section>

          {booking.hotelSelections?.length || booking.addons?.length ? (
            <Section title="Hotels & add-ons">
              {booking.hotelSelections?.map((hotel) => <Row key={`hotel-${hotel.day}`} label={`Day ${hotel.day}${hotel.dayTitle ? ` · ${hotel.dayTitle}` : ""}`}>{hotel.name}{hotel.isDefault ? " (default)" : hotel.amount ? ` · +${formatINR(hotel.unitPrice)} × ${hotel.quantity} ${basisUnit(hotel.priceBasis)} = ${formatINR(hotel.amount)}` : ""}</Row>)}
              {booking.addons?.map((addon) => <Row key={`addon-${addon.id}`} label={`Add-on: ${addon.name}`}>{formatINR(addon.unitPrice)} × {addon.quantity} {basisUnit(addon.priceBasis)} = {formatINR(addon.amount)}</Row>)}
            </Section>
          ) : null}

          {booking.wantsFlight || booking.flightTransactionIds?.length ? (
            <Section title="Flights">
              {booking.flightTransactionIds?.length ? <>
                <Row label="Itineraries">{booking.flightTransactionIds.join(", ")}</Row>
                <Row label="Status">{booking.flightStatus || "—"}</Row>
                <a href="/lms/flight-bookings" className="mt-1 inline-flex items-center gap-1.5 text-sm text-primary underline"><Plane className="size-4" />Open flight bookings</a>
              </> : <p className="text-sm text-muted-foreground">The customer wants flights; none are booked yet.</p>}
            </Section>
          ) : null}

          {documentRows.length ? (
            <Section title="Visa / permit documents">
              <div className="space-y-2">{documentRows.map((row) => (
                <div key={row.label} className="rounded-lg bg-muted/40 p-3"><p className="font-medium">{row.label}{row.name ? <span className="font-normal text-muted-foreground"> · {row.name}</span> : null}</p>{answer("Visa", row.visa)}{answer("Permit", row.permit)}</div>
              ))}</div>
            </Section>
          ) : null}

          <Section title="Visa tracking" action={!adding ? <Button type="button" size="sm" onClick={() => setAdding(true)}><Plus className="size-4" />Add visa tracking</Button> : null}>
            {adding ? (
              <form onSubmit={addVisa} className="space-y-3 rounded-lg border bg-muted/30 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><Label className="mb-1 block text-xs">Applicant</Label>{travellers ? <select value={form.applicant} onChange={(event) => setForm({ ...form, applicant: event.target.value })} className="h-10 w-full rounded-md border bg-background px-2 text-sm">{travellers.map((traveller) => <option key={traveller.label} value={traveller.name ? `${traveller.label} · ${traveller.name}` : traveller.label}>{traveller.name ? `${traveller.label} · ${traveller.name}` : traveller.label}</option>)}</select> : <Input value={form.applicant} onChange={(event) => setForm({ ...form, applicant: event.target.value })} />}</div>
                  <div><Label className="mb-1 block text-xs">Passport number *</Label><Input required minLength={4} value={form.passportNumber} onChange={(event) => setForm({ ...form, passportNumber: event.target.value.toUpperCase() })} /></div>
                  <div><Label className="mb-1 block text-xs">Visa type *</Label><Input required value={form.visaType} onChange={(event) => setForm({ ...form, visaType: event.target.value })} /></div>
                  <div><Label className="mb-1 block text-xs">Expected date</Label><Input type="date" value={form.expectedAt} onChange={(event) => setForm({ ...form, expectedAt: event.target.value })} /></div>
                </div>
                <div><Label className="mb-1 block text-xs">Notes</Label><Textarea rows={2} value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} /></div>
                <p className="text-xs text-muted-foreground">Country: {country || "—"} · linked to {booking.bookingNumber} and the customer account.</p>
                <div className="flex justify-end gap-2"><Button type="button" variant="outline" size="sm" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" size="sm" disabled={saving}>{saving ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}Save tracking</Button></div>
              </form>
            ) : null}
            {visas === null ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading…</p>
              : visas.length ? <ul className="mt-2 space-y-2">{visas.map((visa) => (
                <li key={visa._id} className="flex items-center justify-between gap-3 rounded-lg border p-3 text-sm">
                  <span><b className="font-mono text-xs">{visa.visaNumber}</b> · {visa.visaType} · {visa.passportNumber}{visa.notes ? <span className="block text-xs text-muted-foreground">{visa.notes}</span> : null}</span>
                  <StatusBadge status={visa.status} />
                </li>
              ))}</ul> : !adding ? <p className="text-sm text-muted-foreground">No visa tracking yet.</p> : null}
            <a href="/lms/visas" className="mt-2 inline-block text-xs text-primary underline">All visa applications</a>
          </Section>
        </div>
      </aside>
    </div>
  );
}

import { DataTable } from "@/components/data-table";
import { Plane } from "lucide-react";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";

type FlightRow = {
  _id: { toString(): string };
  transactionId: number;
  supplierTui: string;
  amount: number;
  currency?: string;
  status?: string;
  paymentStatus?: string;
  contactInfo?: { FName?: string; LName?: string; Email?: string; Mobile?: string };
  travellers?: Array<{ FName?: string; LName?: string }>;
  createdAt?: Date;
  supplierBookingResponse?: Record<string, unknown>;
};

const readable = (value?: string) => (value || "pending").replaceAll("_", " ");
export default async function FlightBookingsPage() {
  const business = await getBusiness();
  const FlightBookings = await tenantModel(FlightBooking);
  const bookings = await FlightBookings.collection.find({ businessId: business._id }).sort({ createdAt: -1 }).toArray() as unknown as FlightRow[];
  return <div className="space-y-5"><div><h1 className="text-2xl font-bold">Flight bookings</h1><p className="text-sm text-muted-foreground">Itineraries created through your Benzy flight integration.</p></div>{bookings.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{key:"itinerary",header:"Itinerary"},{key:"traveller",header:"Traveller"},{key:"amount",header:"Amount"},{key:"supplier-status",header:"Supplier status"},{key:"payment",header:"Payment"},{key:"created",header:"Created"}]} rows={[...([bookings.map((booking) => { const contact = booking.contactInfo || {}; const name = `${contact.FName || booking.travellers?.[0]?.FName || "Guest"} ${contact.LName || booking.travellers?.[0]?.LName || ""}`.trim(); return ({id:String(booking._id.toString()),cells:[<div className="p-4"><p className="font-mono font-semibold">{booking.transactionId}</p><p className="mt-1 max-w-64 truncate text-xs text-muted-foreground" title={booking.supplierTui}>{booking.supplierTui}</p></div>,<div className="p-4"><p className="font-medium">{name}</p><p className="text-xs text-muted-foreground">{contact.Email || contact.Mobile || "Contact pending"}</p></div>,<div className="p-4 font-semibold">{booking.currency || "INR"}{Number(booking.amount || 0).toLocaleString("en-IN")}</div>,<div className="p-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${booking.status === "supplier_confirmed" ? "bg-emerald-100 text-emerald-800" : booking.status?.includes("pending") ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>{readable(booking.status)}</span></div>,<div className="p-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${booking.paymentStatus === "paid" ? "bg-emerald-100 text-emerald-800" : booking.paymentStatus === "failed" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{readable(booking.paymentStatus)}</span></div>,<div className="p-4 text-xs text-muted-foreground">{booking.createdAt ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(booking.createdAt)) : "—"}</div>]}); })].flat().filter(Boolean))]} /></CardContent></Card> : <EmptyState icon={Plane} title="No flight bookings yet" description="Flight itineraries will appear here as soon as a customer validates a fare." />}</div>;
}

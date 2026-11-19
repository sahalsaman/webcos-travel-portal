import { Plane } from "lucide-react";
import { getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";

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
  return <div className="space-y-5"><div><h1 className="text-2xl font-bold">Flight bookings</h1><p className="text-sm text-muted-foreground">Itineraries created through your Benzy flight integration.</p></div>{bookings.length ? <Card><CardContent className="overflow-x-auto p-0"><table className="w-full min-w-[900px] text-sm"><thead><tr className="border-b text-left text-muted-foreground"><th className="p-4">Itinerary</th><th className="p-4">Traveller</th><th className="p-4">Amount</th><th className="p-4">Supplier status</th><th className="p-4">Payment</th><th className="p-4">Created</th></tr></thead><tbody>{bookings.map((booking) => { const contact = booking.contactInfo || {}; const name = `${contact.FName || booking.travellers?.[0]?.FName || "Guest"} ${contact.LName || booking.travellers?.[0]?.LName || ""}`.trim(); return <tr key={booking._id.toString()} className="border-b border-border/50 align-top hover:bg-secondary/40"><td className="p-4"><p className="font-mono font-semibold">{booking.transactionId}</p><p className="mt-1 max-w-64 truncate text-xs text-muted-foreground" title={booking.supplierTui}>{booking.supplierTui}</p></td><td className="p-4"><p className="font-medium">{name}</p><p className="text-xs text-muted-foreground">{contact.Email || contact.Mobile || "Contact pending"}</p></td><td className="p-4 font-semibold">{booking.currency || "INR"} {Number(booking.amount || 0).toLocaleString("en-IN")}</td><td className="p-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${booking.status === "supplier_confirmed" ? "bg-emerald-100 text-emerald-800" : booking.status?.includes("pending") ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>{readable(booking.status)}</span></td><td className="p-4"><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${booking.paymentStatus === "paid" ? "bg-emerald-100 text-emerald-800" : booking.paymentStatus === "failed" ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>{readable(booking.paymentStatus)}</span></td><td className="p-4 text-xs text-muted-foreground">{booking.createdAt ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short" }).format(new Date(booking.createdAt)) : "—"}</td></tr>; })}</tbody></table></CardContent></Card> : <EmptyState icon={Plane} title="No flight bookings yet" description="Flight itineraries will appear here as soon as a customer validates a fare." />}</div>;
}

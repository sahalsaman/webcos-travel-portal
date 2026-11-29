import { DataTable } from "@/components/data-table";
import { Landmark } from "lucide-react";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { listTenantEarnings } from "@/lib/dashboard";
import { formatDate, formatINR } from "@/lib/utils";

type EarningRow = { _id: string; bookingNumber: string; trip?: { title?: string; destination?: string }; partner?: { businessName?: string } | null; travelerDetails?: { name?: string }; totalAmount: number; adminEarnings: number; createdAt: string };

export default async function TenantEarningsPage() {
  const earnings = await listTenantEarnings() as EarningRow[];
  const total = earnings.reduce((sum, item) => sum + Number(item.adminEarnings || 0), 0);
  return <div className="space-y-5"><div><h2 className="text-xl font-bold">Agency Earnings</h2><p className="text-sm text-muted-foreground">Agency earnings from completed payment transactions.</p></div><div className="flex flex-wrap gap-x-8 gap-y-2 rounded-lg border border-border bg-secondary/30 px-4 py-3 text-sm"><p><span className="text-muted-foreground">Paid bookings:</span> <span className="font-bold">{earnings.length}</span></p><p><span className="text-muted-foreground">Total agency earnings:</span> <span className="font-bold text-primary">{formatINR(total)}</span></p></div>{earnings.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{key:"booking",header:"Booking"},{key:"itinerary",header:"Itinerary"},{key:"customer",header:"Customer"},{key:"source",header:"Source"},{key:"booking-amount",header:"Booking amount"},{key:"agency-earning",header:"Agency earning"},{key:"date",header:"Date"}]} rows={[...([earnings.map((item) => ({id:String(item._id),cells:[<div className="p-4 font-mono text-xs">{item.bookingNumber}</div>,<div className="p-4"><p className="font-medium">{item.trip?.title || "—"}</p><p className="text-xs text-muted-foreground">{item.trip?.destination}</p></div>,<div className="p-4">{item.travelerDetails?.name || "—"}</div>,<div className="p-4">{item.partner?.businessName || "Direct"}</div>,<div className="p-4">{formatINR(item.totalAmount)}</div>,<div className="p-4 font-bold text-primary">{formatINR(item.adminEarnings)}</div>,<div className="p-4 text-muted-foreground">{formatDate(item.createdAt)}</div>]}))].flat().filter(Boolean))]} /></CardContent></Card> : <EmptyState icon={Landmark} title="No agency earnings yet" description="Paid booking earnings will appear here." />}</div>;
}

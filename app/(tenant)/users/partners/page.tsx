import { DataTable } from "@/components/data-table";
import { Users } from "lucide-react";
import { Avatar } from "@/components/avatar";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { PartnerActions } from "@/components/partner-actions";
import { PartnerInviteDrawer } from "@/components/partner-invite-drawer";
import { listTenantPartners } from "@/lib/dashboard";
import { formatINR } from "@/lib/utils";

type Row = { _id: string; businessName: string; slug: string; partnerType: string; status: string; totalEarnings: number; pendingEarnings: number; user?: { name: string; email: string } };
export default async function PartnersPage() {
  const partners = await listTenantPartners() as Row[];
  return <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Partners</h2><p className="text-sm text-muted-foreground">{partners.length} invited or registered partners</p></div><PartnerInviteDrawer /></div>{partners.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{key:"business",header:"Business"},{key:"type",header:"Type"},{key:"link",header:"Link"},{key:"earnings",header:"Earnings"},{key:"status",header:"Status"},{key:"action",header:"Action"}]} rows={[...([partners.map((item) => ({id:String(item._id),cells:[<div className="p-4"><div className="flex items-center gap-3"><Avatar name={item.businessName} size={38} /><div><p className="font-medium">{item.businessName}</p><p className="text-xs text-muted-foreground">{item.user?.email}</p></div></div></div>,<div className="p-4">{item.partnerType}</div>,<div className="p-4 font-mono text-xs">/p/{item.slug}</div>,<div className="p-4"><p>{formatINR(item.totalEarnings)}</p><p className="text-xs text-muted-foreground">{formatINR(item.pendingEarnings)} pending</p></div>,<div className="p-4"><StatusBadge status={item.status} /></div>,<div data-row-actions="" className="p-4"><PartnerActions id={item._id} status={item.status} /></div>]}))].flat().filter(Boolean))]} /></CardContent></Card> : <EmptyState icon={Users} title="No partners yet" action={<PartnerInviteDrawer />} />}</div>;
}

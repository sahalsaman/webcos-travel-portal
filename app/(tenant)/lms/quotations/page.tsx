import { DataTable } from "@/components/data-table";
import { FileText } from "lucide-react";
import { QuotationDrawer } from "@/components/quotation-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { listTenantLeads, listTenantQuotations, listTenantTravelers } from "@/lib/dashboard";
import { formatDate, formatINR } from "@/lib/utils";
import type { LeadDTO, QuotationDTO, UserDTO } from "@/types";
import { QuotationRowActions } from "@/components/record-row-actions";
import { getBusiness } from "@/lib/business";

export default async function LmsQuotationsPage() {
  // Itineraries are not preloaded: the list query trims day titles, so the drawer fetches full packages on open.
  const [quotations, leads, customerRecords] = await Promise.all([listTenantQuotations() as Promise<QuotationDTO[]>, listTenantLeads() as Promise<LeadDTO[]>, listTenantTravelers()]);
  const business = await getBusiness();
  const customers = customerRecords as unknown as UserDTO[];
  const drawer = (quotation?: QuotationDTO) => <QuotationDrawer quotation={quotation} leads={leads} customers={customers} />;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Quotations</h2><p className="text-sm text-muted-foreground">{quotations.length} customer quotations</p></div>{drawer()}</div>
    {quotations.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{key:"quotation",header:"Quotation"},{key:"customer-lead",header:"Customer / Lead"},{key:"valid-until",header:"Valid until"},{key:"amount",header:"Amount"},{key:"status",header:"Status"},{key:"actions",header:"Action",actionMenu:true}]} rows={[...([quotations.map((quotation) => { const lead = typeof quotation.lead === "object" ? quotation.lead : null; return ({id:String(quotation._id),cells:[<div className="p-4"><p className="font-mono text-xs">{quotation.quotationNumber}</p><p className="font-medium">{quotation.title}</p></div>,<div className="p-4"><p className="font-medium">{quotation.customerName}</p><p className="text-xs text-muted-foreground">{lead ? `${lead.leadNumber} · ` : ""}{quotation.customerPhone}</p></div>,<div className="p-4">{formatDate(quotation.validUntil)}</div>,<div className="p-4 font-bold">{formatINR(quotation.totalAmount)}</div>,<div className="p-4"><StatusBadge status={quotation.status} /></div>,<div key="actions" data-row-actions="" className="p-4 text-right"><QuotationRowActions quotation={quotation} leads={leads} customers={customers} siteUrl={business.siteUrl ?? ""} /></div>]}); })].flat().filter(Boolean))]} /></CardContent></Card> : <EmptyState icon={FileText} title="No quotations yet" description="Create a customer-specific itinerary quotation." action={drawer()} />}
  </div>;
}

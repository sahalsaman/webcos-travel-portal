import { DataTable } from "@/components/data-table";
import { FileText } from "lucide-react";
import { QuotationDrawer } from "@/components/quotation-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { listTenantLeads, listTenantQuotations, listTenantTravelers, listTenantTrips } from "@/lib/dashboard";
import { formatDate, formatINR } from "@/lib/utils";
import type { LeadDTO, QuotationDTO, TripDTO, UserDTO } from "@/types";
import { Mail, MessageCircle} from "lucide-react";
import { useBusinessBrand } from "@/components/business-brand";
import { TableRowActions } from "@/components/table-row-actions";

export default async function LmsQuotationsPage() {
   function QuotationShareActions({ quotation: q }: { quotation: QuotationDTO }) {
  const brand = useBusinessBrand();
  const digits = (q.customerPhone || "").replace(/\D/g, "");
  const phone = digits.length === 10 ? `91${digits}` : digits;

  const message = () => encodeURIComponent(
    `Hello ${q.customerName},\n\nYour quotation ${q.quotationNumber} for ${q.title} is ready.\n\nTotal: ${formatINR(q.totalAmount)}\nValid until: ${new Date(q.validUntil).toLocaleDateString("en-IN")}\n\nView quotation: ${new URL(`/quotation/${q.shareToken}`, brand.siteUrl)}`
  );

  const subject = encodeURIComponent(`Quotation ${q.quotationNumber} - ${q.title}`);

  return <TableRowActions label={`Actions for ${q.quotationNumber}`} actions={[
    {
      key: "whatsapp", label: "Send WhatsApp", icon: MessageCircle, disabled: !phone,
      onClick: () => { window.open(`https://wa.me/${phone}?text=${message()}`, "_blank", "noopener,noreferrer"); },
    },
    {
      key: "email", label: "Send Email", icon: Mail, disabled: !q.customerEmail,
      onClick: () => { window.location.href = `mailto:${q.customerEmail}?subject=${subject}&body=${message()}`; },
    },
  ]} />;
}
  const [quotations, leads, customerRecords, itineraries] = await Promise.all([listTenantQuotations() as Promise<QuotationDTO[]>, listTenantLeads() as Promise<LeadDTO[]>, listTenantTravelers(), listTenantTrips() as Promise<TripDTO[]>]);
  const customers = customerRecords as unknown as UserDTO[];
  const drawer = (quotation?: QuotationDTO) => <QuotationDrawer quotation={quotation} leads={leads} customers={customers} itineraries={itineraries} />;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Quotations</h2><p className="text-sm text-muted-foreground">{quotations.length} customer quotations</p></div>{drawer()}</div>
    {quotations.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{key:"quotation",header:"Quotation"},{key:"customer-lead",header:"Customer / Lead"},{key:"valid-until",header:"Valid until"},{key:"amount",header:"Amount"},{key:"status",header:"Status"},{key:"send",header:"Send"},{key:"edit",header:"Edit"}]} rows={[...([quotations.map((quotation) => { const lead = typeof quotation.lead === "object" ? quotation.lead : null; return ({id:String(quotation._id),cells:[<div className="p-4"><p className="font-mono text-xs">{quotation.quotationNumber}</p><p className="font-medium">{quotation.title}</p></div>,<div className="p-4"><p className="font-medium">{quotation.customerName}</p><p className="text-xs text-muted-foreground">{lead ? `${lead.leadNumber} · ` : ""}{quotation.customerPhone}</p></div>,<div className="p-4">{formatDate(quotation.validUntil)}</div>,<div className="p-4 font-bold">{formatINR(quotation.totalAmount)}</div>,<div className="p-4"><StatusBadge status={quotation.status} /></div>,<div className="p-4"><QuotationShareActions quotation={quotation} /></div>,<div className="p-4 text-right">{drawer(quotation)}</div>]}); })].flat().filter(Boolean))]} /></CardContent></Card> : <EmptyState icon={FileText} title="No quotations yet" description="Create a customer-specific itinerary quotation." action={drawer()} />}
  </div>;
}

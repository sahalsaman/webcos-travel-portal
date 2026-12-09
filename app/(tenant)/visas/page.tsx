import { DataTable } from "@/components/data-table";
import { Stamp } from "lucide-react";
import { VisaDrawer } from "@/components/visa-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { listTenantLeads, listTenantTravelers, listTenantVisas } from "@/lib/dashboard";
import { formatDate } from "@/lib/utils";
import type { VisaApplicationDTO, UserDTO } from "@/types";
import { VisaRowActions } from "@/components/record-row-actions";

export default async function VisasPage() {
  const [visas, leads, customers] = await Promise.all([listTenantVisas() as Promise<VisaApplicationDTO[]>, listTenantLeads(), listTenantTravelers() as Promise<UserDTO[]>]);
  return <div className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-bold">Visa Tracking</h1><p className="text-muted-foreground">{visas.length} visa applications</p></div><VisaDrawer leads={leads} customers={customers} /></div>{visas.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{key:"case",header:"Case"},{key:"applicant",header:"Applicant"},{key:"passport",header:"Passport"},{key:"destination-type",header:"Destination / Type"},{key:"timeline",header:"Timeline"},{key:"status",header:"Status"},{key:"action",header:"Action"}]} rows={[...([visas.map((visa) => ({id:String(visa._id),cells:[<div className="p-4"><p className="font-mono text-xs">{visa.visaNumber}</p><p className="text-xs text-muted-foreground">{visa.bookingNumber || "No booking linked"}</p></div>,<div className="p-4"><p className="font-medium">{visa.applicantName}</p><p className="text-xs text-muted-foreground">{visa.phone}</p></div>,<div className="p-4 font-mono text-xs">{visa.passportNumber}</div>,<div className="p-4"><p>{visa.destinationCountry}</p><p className="text-xs text-muted-foreground">{visa.visaType}</p></div>,<div className="p-4 text-xs"><p>Submitted: {visa.submittedAt ? formatDate(visa.submittedAt) : "—"}</p><p>Expected: {visa.expectedAt ? formatDate(visa.expectedAt) : "—"}</p></div>,<div className="p-4"><StatusBadge status={visa.status} /></div>,<div key="actions" data-row-actions="" className="p-4 text-right"><VisaRowActions visa={visa} leads={leads} customers={customers} /></div>]}))].flat().filter(Boolean))]} /></CardContent></Card> : <EmptyState icon={Stamp} title="No visa cases" description="Add a visa application to start tracking documents, submission, and approval." action={<VisaDrawer leads={leads} customers={customers} />} />}</div>;
}

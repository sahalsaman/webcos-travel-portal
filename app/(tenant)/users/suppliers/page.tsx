import { DataTable } from "@/components/data-table";
import { Handshake } from "lucide-react";
import { SupplierDrawer } from "@/components/supplier-drawer";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { listTenantSuppliers } from "@/lib/dashboard";
import type { SupplierDTO } from "@/types";

export default async function SuppliersPage() {
  const suppliers = await listTenantSuppliers() as SupplierDTO[];
  return <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Suppliers</h2><p className="text-sm text-muted-foreground">{suppliers.length} operational suppliers</p></div><SupplierDrawer /></div>{suppliers.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{key:"supplier",header:"Supplier"},{key:"type",header:"Type"},{key:"contact",header:"Contact"},{key:"location",header:"Location"},{key:"commission",header:"Commission"},{key:"status",header:"Status"},{key:"action",header:"Action"}]} rows={[...([suppliers.map((item) => ({id:String(item._id),cells:[<div className="p-4"><p className="font-medium">{item.companyName}</p><p className="text-xs text-muted-foreground">{item.contactName || "No contact person"}</p></div>,<div className="p-4">{item.type}</div>,<div className="p-4"><p>{item.phone}</p><p className="text-xs text-muted-foreground">{item.email || "—"}</p></div>,<div className="p-4">{[item.city, item.country].filter(Boolean).join(", ")}</div>,<div className="p-4">{item.commissionRate}%</div>,<div className="p-4"><StatusBadge status={item.status} /></div>,<div className="p-4 text-right"><SupplierDrawer supplier={item} /></div>]}))].flat().filter(Boolean))]} /></CardContent></Card> : <EmptyState icon={Handshake} title="No suppliers yet" action={<SupplierDrawer />} />}</div>;
}

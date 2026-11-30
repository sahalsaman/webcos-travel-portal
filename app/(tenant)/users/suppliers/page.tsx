import { SupplierDrawer } from "@/components/supplier-drawer";
import { SuppliersTable } from "@/components/tenant/suppliers-table";
import { listTenantSuppliers } from "@/lib/dashboard";
import type { SupplierDTO } from "@/types";

export default async function SuppliersPage() {
  const suppliers = await listTenantSuppliers() as SupplierDTO[];
  return <div className="space-y-5"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Suppliers</h2><p className="text-sm text-muted-foreground">{suppliers.length} operational suppliers</p></div><SupplierDrawer /></div><SuppliersTable suppliers={suppliers} /></div>;
}

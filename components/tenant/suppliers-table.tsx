"use client";

import { Handshake, Pencil, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/card";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { SupplierDrawer } from "@/components/supplier-drawer";
import { TableRowActions } from "@/components/table-row-actions";
import type { SupplierDTO } from "@/types";

export function SuppliersTable({ suppliers }: { suppliers: SupplierDTO[] }) {
  if (!suppliers.length) return <EmptyState icon={Handshake} title="No suppliers yet" action={<SupplierDrawer />} />;

  return <Card><CardContent className="overflow-x-auto p-0"><DataTable
    columns={[{ key: "supplier", header: "Supplier" }, { key: "type", header: "Type" }, { key: "contact", header: "Contact" }, { key: "location", header: "Location" }, { key: "commission", header: "Commission" }, { key: "status", header: "Status" }, { key: "action", header: "Action" }]}
    rows={suppliers.map((supplier) => ({ id: String(supplier._id), cells: [
      <div key="supplier" className="p-4"><p className="font-medium">{supplier.companyName}</p><p className="text-xs text-muted-foreground">{supplier.contactName || "No contact person"}</p></div>,
      <div key="type" className="p-4">{supplier.type}</div>,
      <div key="contact" className="p-4"><p>{supplier.phone}</p><p className="text-xs text-muted-foreground">{supplier.email || "—"}</p></div>,
      <div key="location" className="p-4">{[supplier.city, supplier.country].filter(Boolean).join(", ")}</div>,
      <div key="commission" className="p-4">{supplier.commissionRate}%</div>,
      <div key="status" className="p-4"><StatusBadge status={supplier.status} /></div>,
      <div key="action" className="p-4 text-right"><TableRowActions label={`Actions for ${supplier.companyName}`} actions={[
        { key: "edit", label: "Edit", icon: Pencil, render: () => <SupplierDrawer supplier={supplier} menuItem /> },
        { key: "delete", label: "Delete", icon: Trash2, destructive: true, api: `/api/tenant/suppliers/${supplier._id}`, name: "Supplier", confirmation: `Delete ${supplier.companyName}? Suppliers with assigned inventory cannot be deleted.` },
      ]} /></div>,
    ] }))}
  /></CardContent></Card>;
}

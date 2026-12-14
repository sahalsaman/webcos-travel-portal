"use client";

import { Pencil, Trash2 } from "lucide-react";
import { TableRowActions } from "@/components/table-row-actions";

export function InventoryActions({ id, name, kind, onEdit }: { id: string; name: string; kind: "hotel" | "vehicle"; onEdit: () => void }) {
  const label = kind === "hotel" ? "Hotel" : "Transportation";
  return <TableRowActions label={`Actions for ${name}`} actions={[
    { key: "edit", label: "Edit", icon: Pencil, onClick: onEdit },
    { key: "delete", label: "Delete", icon: Trash2, destructive: true, api: `/api/tenant/inventory-assets/${id}?kind=${kind}`, name: label, confirmation: `Delete ${name}? ${kind === "hotel" ? "Hotels with reservations cannot be deleted." : ""}` },
  ]} />;
}

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
InventoryActions.displayName = "InventoryActions";

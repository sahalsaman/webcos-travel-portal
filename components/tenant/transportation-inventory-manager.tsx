"use client";

import { Pencil, Plus, Truck, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/button";
import { Card, CardContent } from "@/components/card";
import { CloudinaryImageGallery } from "@/components/cloudinary-image-urls-field";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Select } from "@/components/select";
import { Textarea } from "@/components/textarea";
import { InventoryActions } from "@/components/tenant/inventory-actions";
import type { InventoryAssetDTO, SupplierDTO } from "@/types";

export function TransportationInventoryManager({ items, suppliers }: { items: InventoryAssetDTO[]; suppliers: SupplierDTO[] }) {
  const [editing, setEditing] = useState<InventoryAssetDTO | null | undefined>();
  return <div className="space-y-5">
    <div className="flex items-center justify-between"><div><h2 className="text-xl font-bold">Transportation</h2><p className="text-sm text-muted-foreground">Manage vehicles used in package itineraries.</p></div><Button onClick={() => setEditing(null)}><Plus className="size-4" />Add transportation</Button></div>
    {items.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{ key: "name", header: "Name" }, { key: "supplier", header: "Supplier" }, { key: "type", header: "Type" }, { key: "action", header: "" }]} rows={items.map((item) => ({ id: String(item._id), cells: [<div key="name" className="p-4 font-semibold">{item.name}</div>, <div key="supplier" className="p-4">{typeof item.supplier === "string" ? "—" : item.supplier.companyName}</div>, <div key="type" className="p-4 text-sm text-muted-foreground">{item.vehicleType || "—"}</div>, <div key="action" className="p-4 text-right"><InventoryActions id={item._id} name={item.name} kind="vehicle" onEdit={() => setEditing(item)} /></div>] }))} /></CardContent></Card> : <EmptyState icon={Truck} title="No transportation added" action={<Button onClick={() => setEditing(null)}>Add transportation</Button>} />}
    {editing !== undefined ? <TransportationDrawer asset={editing} suppliers={suppliers} close={() => setEditing(undefined)} /> : null}
  </div>;
}

function TransportationDrawer({ asset, suppliers, close }: { asset: InventoryAssetDTO | null; suppliers: SupplierDTO[]; close: () => void }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ supplier: typeof asset?.supplier === "string" ? asset.supplier : asset?.supplier?._id ?? "", name: asset?.name ?? "", vehicleType: asset?.vehicleType ?? "", image: asset?.image ?? "", description: asset?.description ?? "", status: asset?.status ?? "active" });
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setSaving(true);
    try {
      const response = await fetch(asset ? `/api/tenant/inventory-assets/${asset._id}` : "/api/tenant/inventory-assets", { method: asset ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, kind: "vehicle", images: [], propertyHighlights: [], facilities: [], rooms: [], additianalInclude: [], directHotelBooking: false, additionalTax: false, taxLabel: "GST", taxPercentage: 0, country: "", state: "", city: "", googleMapsUrl: "" }) });
      const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.message || "Unable to save transportation");
      toast.success("Transportation saved"); router.refresh(); close();
    } catch (error) { toast.error((error as Error).message); setSaving(false); }
  }
  return <div className="fixed inset-0 z-[80]"><button className="absolute inset-0 bg-black/45" onClick={close} aria-label="Close" /><aside className="absolute right-0 top-0 h-full w-full max-w-xl overflow-y-auto bg-background shadow-2xl"><div className="sticky top-0 flex items-center justify-between border-b bg-background p-5"><h2 className="text-lg font-bold">{asset ? "Edit" : "Add"} transportation</h2><Button size="icon" variant="ghost" onClick={close}><X /></Button></div><form onSubmit={submit} className="space-y-5 p-5"><Field label="Supplier"><Select required value={form.supplier} onChange={(event) => set("supplier", event.target.value)}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.companyName}</option>)}</Select></Field><Field label="Name"><Input required value={form.name} onChange={(event) => set("name", event.target.value)} placeholder="e.g. Tempo Traveller" /></Field><Field label="Vehicle type"><Input value={form.vehicleType} onChange={(event) => set("vehicleType", event.target.value)} placeholder="e.g. Minibus" /></Field><CloudinaryImageGallery label="Image" images={form.image ? [form.image] : []} onChange={(images) => set("image", images[0] ?? "")} multiple={false} /><Field label="Description"><Textarea value={form.description} onChange={(event) => set("description", event.target.value)} /></Field><Field label="Status"><Select value={form.status} onChange={(event) => set("status", event.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></Select></Field><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={close}>Cancel</Button><Button disabled={saving}>{saving ? "Saving…" : "Save"}</Button></div></form></aside></div>;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block text-sm font-medium">{label}<span className="mt-1 block">{children}</span></label>; }

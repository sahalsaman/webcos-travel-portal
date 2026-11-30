"use client";

import { Plus, Trash2, Truck, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/button";
import { Card, CardContent } from "@/components/card";
import { CloudinaryImageGallery } from "@/components/cloudinary-image-urls-field";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Select } from "@/components/select";
import { Textarea } from "@/components/textarea";
import { InventoryActions } from "@/components/tenant/inventory-actions";
import type { InventoryAssetDTO, SupplierDTO } from "@/types";

const vehicleTypes = ["2 wheeler", "3 wheeler", "4 wheeler", "4 wheeler AC", "SUV", "Van", "Minibus", "Coach", "Other"];
type VehicleRow = { name: string; type: string; numberOfVehicles: number; remark: string };
const blankVehicle = (): VehicleRow => ({ name: "", type: "4 wheeler", numberOfVehicles: 1, remark: "" });

export function TransportationInventoryManager({ items, suppliers }: { items: InventoryAssetDTO[]; suppliers: SupplierDTO[] }) {
  const [editing, setEditing] = useState<InventoryAssetDTO | null | undefined>();
  return <div className="space-y-5">
    <div className="flex items-center justify-between"><div><h2 className="text-xl font-bold">Transportation</h2><p className="text-sm text-muted-foreground">Manage vehicles used in package itineraries.</p></div><Button onClick={() => setEditing(null)}><Plus className="size-4" />Add transportation</Button></div>
    {items.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[
      { key: "name", header: "Transportation" }, { key: "supplier", header: "Supplier" }, { key: "type", header: "Vehicle type" }, { key: "status", header: "Status" }, { key: "action", header: "" },
    ]} rows={items.map((item) => {
      const supplier = typeof item.supplier === "string" ? null : item.supplier;
      return { id: String(item._id), cells: [
        <div key="name" className="p-4"><p className="font-semibold">{item.name}</p><p className="text-xs text-muted-foreground">{[item.city, item.country].filter(Boolean).join(", ") || "Location not set"}</p></div>,
        <div key="supplier" className="p-4"><p>{supplier?.companyName || "—"}</p><p className="text-xs text-muted-foreground">{supplier?.phone || "No phone number"}</p></div>,
        <div key="type" className="p-4 text-sm text-muted-foreground">{item.vehicleType || item.vehicles?.map((vehicle) => vehicle.type).join(", ") || "—"}</div>,
        <div key="status" className="p-4"><span className={`rounded-full px-2.5 py-1 text-xs font-medium ${item.status === "inactive" ? "bg-muted text-muted-foreground" : "bg-emerald-100 text-emerald-700"}`}>{item.status === "inactive" ? "Inactive" : "Active"}</span></div>,
        <div key="action" className="p-4 text-right"><InventoryActions id={item._id} name={item.name} kind="vehicle" onEdit={() => setEditing(item)} /></div>,
      ] };
    })} /></CardContent></Card> : <EmptyState icon={Truck} title="No transportation added" action={<Button onClick={() => setEditing(null)}>Add transportation</Button>} />}
    {editing !== undefined ? <TransportationDrawer asset={editing} suppliers={suppliers} close={() => setEditing(undefined)} /> : null}
  </div>;
}

function TransportationDrawer({ asset, suppliers, close }: { asset: InventoryAssetDTO | null; suppliers: SupplierDTO[]; close: () => void }) {
  const router = useRouter(); const [saving, setSaving] = useState(false);
  const existing = asset?.vehicles?.length ? asset.vehicles : asset ? [{ name: asset.name, type: asset.vehicleType || "4 wheeler", numberOfVehicles: asset.numberOfVehicle || 1, remark: asset.remark || asset.description }] : [blankVehicle()];
  const [form, setForm] = useState({ supplier: typeof asset?.supplier === "string" ? asset.supplier : asset?.supplier?._id ?? "", image: asset?.image ?? "", status: asset?.status ?? "active", city: asset?.city ?? "", state: asset?.state ?? "", country: asset?.country ?? "" });
  const [vehicles, setVehicles] = useState<VehicleRow[]>(existing);
  const set = (key: keyof typeof form, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const updateVehicle = (index: number, key: keyof VehicleRow, value: string | number) => setVehicles((current) => current.map((vehicle, row) => row === index ? { ...vehicle, [key]: value } : vehicle));
  async function submit(event: React.FormEvent) { event.preventDefault(); if (vehicles.some((vehicle) => !vehicle.name.trim() || !vehicle.type)) return toast.error("Complete each vehicle row"); setSaving(true); const primary = vehicles[0]; try { const response = await fetch(asset ? `/api/tenant/inventory-assets/${asset._id}` : "/api/tenant/inventory-assets", { method: asset ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...form, kind: "vehicle", vehicles, name: primary.name, vehicleType: primary.type, numberOfVehicle: primary.numberOfVehicles, remark: primary.remark, description: primary.remark, images: [], propertyHighlights: [], facilities: [], rooms: [], additianalInclude: [], directHotelBooking: false, additionalTax: false, taxLabel: "GST", taxPercentage: 0, googleMapsUrl: "" }) }); const data = await response.json(); if (!response.ok || !data.success) throw new Error(data.message || "Unable to save transportation"); toast.success("Transportation saved"); router.refresh(); close(); } catch (error) { toast.error((error as Error).message); setSaving(false); } }
  return <div className="fixed inset-0 z-[80]"><button className="absolute inset-0 bg-black/45" onClick={close} aria-label="Close" /><aside className="absolute right-0 top-0 h-full w-full max-w-3xl overflow-y-auto bg-background shadow-2xl"><div className="sticky top-0 z-10 flex items-center justify-between border-b bg-background p-5"><h2 className="text-lg font-bold">{asset ? "Edit" : "Add"} transportation</h2><Button size="icon" variant="ghost" onClick={close}><X /></Button></div><form onSubmit={submit} className="space-y-5 p-5"><div className="grid gap-4 sm:grid-cols-2"><Field label="Supplier"><Select required value={form.supplier} onChange={(event) => set("supplier", event.target.value)}><option value="">Select supplier</option>{suppliers.map((supplier) => <option key={supplier._id} value={supplier._id}>{supplier.companyName}</option>)}</Select></Field><Field label="Status"><Select value={form.status} onChange={(event) => set("status", event.target.value)}><option value="active">Active</option><option value="inactive">Inactive</option></Select></Field></div><VehicleTable vehicles={vehicles} update={updateVehicle} remove={(index) => setVehicles((current) => current.filter((_, row) => row !== index))} add={() => setVehicles((current) => [...current, blankVehicle()])} /><div className="grid gap-4 sm:grid-cols-3"><Field label="City"><Input value={form.city} onChange={(event) => set("city", event.target.value)} /></Field><Field label="State"><Input value={form.state} onChange={(event) => set("state", event.target.value)} /></Field><Field label="Country"><Input value={form.country} onChange={(event) => set("country", event.target.value)} /></Field></div><CloudinaryImageGallery label="Image" images={form.image ? [form.image] : []} onChange={(images) => set("image", images[0] ?? "")} multiple={false} /><div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={close}>Cancel</Button><Button disabled={saving}>{saving ? "Saving…" : "Save"}</Button></div></form></aside></div>;
}

function VehicleTable({ vehicles, update, remove, add }: { vehicles: VehicleRow[]; update: (index: number, key: keyof VehicleRow, value: string | number) => void; remove: (index: number) => void; add: () => void }) { return <section className="rounded-xl border"><div className="flex items-center justify-between border-b px-4 py-3"><div><h3 className="font-medium">Vehicles</h3><p className="text-xs text-muted-foreground">Add the vehicles provided by this transportation supplier.</p></div><Button type="button" size="sm" onClick={add}><Plus className="size-4" />Add vehicle</Button></div><div className="overflow-x-auto"><div className="min-w-[720px]"><div className="grid grid-cols-[1.25fr_1fr_150px_1.5fr_42px] gap-3 border-b bg-muted/40 px-4 py-2 text-xs font-medium text-muted-foreground"><span>Vehicle name</span><span>Type</span><span>No. of vehicles</span><span>Remark</span><span /></div>{vehicles.map((vehicle, index) => <div key={index} className="grid grid-cols-[1.25fr_1fr_150px_1.5fr_42px] gap-3 border-b px-4 py-3 last:border-0"><Input required value={vehicle.name} onChange={(event) => update(index, "name", event.target.value)} placeholder="e.g. Innova Crysta" /><Select value={vehicle.type} onChange={(event) => update(index, "type", event.target.value)}>{vehicleTypes.map((type) => <option key={type} value={type}>{type}</option>)}</Select><Input required type="number" min="1" value={vehicle.numberOfVehicles} onChange={(event) => update(index, "numberOfVehicles", Number(event.target.value))} /><Textarea value={vehicle.remark} onChange={(event) => update(index, "remark", event.target.value)} className="min-h-9" placeholder="Optional notes" /><Button type="button" variant="ghost" size="icon" disabled={vehicles.length === 1} className="text-destructive" onClick={() => remove(index)} aria-label="Remove vehicle"><Trash2 className="size-4" /></Button></div>)}</div></div></section>; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <label className="block text-sm font-medium">{label}<span className="mt-1 block">{children}</span></label>; }

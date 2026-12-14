"use client";

import { useState } from "react";
import { PackagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Select } from "@/components/select";
import { Textarea } from "@/components/textarea";
import { CloudinaryImageGallery } from "@/components/tenant/cloudinary-image-urls-field";
import { FormDialog } from "@/components/tenant/itinerary-editor";
import { PRICE_BASES, PRICE_BASIS_LABELS } from "@/lib/price-basis";
import type { PackageAddon } from "@/types";

const NEW_ADDON: PackageAddon = { name: "", image: "", description: "", price: 0, priceBasis: "person" };

/** Optional extras travellers can add while booking (airport transfer, scuba dive, candle-light dinner …), added and edited in a popup. */
export function PackageAddonsEditor({ value, onChange, extraAction }: { value: PackageAddon[]; onChange: (addons: PackageAddon[]) => void; extraAction?: React.ReactNode }) {
  const [editing, setEditing] = useState<{ index?: number; addon: PackageAddon } | null>(null);
  const save = () => {
    if (!editing) return;
    const addon = { ...editing.addon, name: editing.addon.name.trim(), price: Math.max(0, Number(editing.addon.price) || 0) };
    if (!addon.name) { toast.error("Enter the add-on name."); return; }
    onChange(editing.index === undefined ? [...value, addon] : value.map((item, position) => position === editing.index ? addon : item));
    setEditing(null);
  };
  const set = (patch: Partial<PackageAddon>) => setEditing((current) => current ? { ...current, addon: { ...current.addon, ...patch } } : current);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><PackagePlus className="size-5 text-primary" />Add-ons</h2>
          <p className="text-sm text-muted-foreground">Optional extras the traveller can add while booking. Their price is added to the booking total.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => setEditing({ addon: { ...NEW_ADDON } })}><Plus className="size-4" />Add add-on</Button>
          {extraAction}
        </div>
      </div>
      {value.length ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {value.map((addon, index) => (
            <div key={addon._id ?? `new-${index}`} className="flex items-start gap-3 rounded-xl border p-3">
              {addon.image ? <span className="size-14 shrink-0 rounded-md bg-secondary bg-cover bg-center" style={{ backgroundImage: `url(${JSON.stringify(addon.image)})` }} aria-hidden /> : null}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{addon.name}</p>
                <p className="text-sm text-muted-foreground">₹{Number(addon.price || 0).toLocaleString("en-IN")} · {PRICE_BASIS_LABELS[addon.priceBasis as keyof typeof PRICE_BASIS_LABELS] ?? addon.priceBasis}</p>
                {addon.description ? <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{addon.description}</p> : null}
              </div>
              <Button type="button" variant="outline" size="sm" onClick={() => setEditing({ index, addon: { ...addon } })}><Pencil className="size-3.5" />Edit</Button>
              <Button type="button" variant="ghost" size="icon" aria-label={`Remove add-on ${addon.name || index + 1}`} onClick={() => onChange(value.filter((_, position) => position !== index))}><Trash2 className="size-4 text-destructive" /></Button>
            </div>
          ))}
        </div>
      ) : <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No add-ons yet.</p>}

      {editing ? <FormDialog title={editing.index === undefined ? "Add add-on" : "Edit add-on"} onClose={() => setEditing(null)} onSave={save}>
        <div><Label className="mb-1.5 block">Name *</Label><Input autoFocus maxLength={80} value={editing.addon.name} onChange={(event) => set({ name: event.target.value })} placeholder="e.g. Airport transfer" /></div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label className="mb-1.5 block">Price (₹) *</Label><Input type="number" min={0} step="1" value={editing.addon.price} onChange={(event) => set({ price: Number(event.target.value) })} /></div>
          <div><Label className="mb-1.5 block">Charged</Label><Select value={editing.addon.priceBasis} onChange={(event) => set({ priceBasis: event.target.value })}>{PRICE_BASES.map((basis) => <option key={basis} value={basis}>{PRICE_BASIS_LABELS[basis]}</option>)}</Select></div>
        </div>
        <div><Label className="mb-1.5 block">Description</Label><Textarea rows={2} maxLength={500} value={editing.addon.description} onChange={(event) => set({ description: event.target.value })} placeholder="What the traveller gets" /></div>
        <CloudinaryImageGallery label="Image" description="Shown on the booking form." multiple={false} images={editing.addon.image ? [editing.addon.image] : []} onChange={(images) => set({ image: images[0] ?? "" })} />
      </FormDialog> : null}
    </div>
  );
}

"use client";

import { PackagePlus, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Select } from "@/components/select";
import { Textarea } from "@/components/textarea";
import { CloudinaryImageGallery } from "@/components/tenant/cloudinary-image-urls-field";
import { PRICE_BASES, PRICE_BASIS_LABELS } from "@/lib/price-basis";
import type { PackageAddon } from "@/types";

/** Optional extras travellers can add while booking (airport transfer, scuba dive, candle-light dinner …). */
export function PackageAddonsEditor({ value, onChange, extraAction }: { value: PackageAddon[]; onChange: (addons: PackageAddon[]) => void; extraAction?: React.ReactNode }) {
  const update = (index: number, patch: Partial<PackageAddon>) => onChange(value.map((addon, position) => (position === index ? { ...addon, ...patch } : addon)));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><PackagePlus className="size-5 text-primary" />Add-ons</h2>
          <p className="text-sm text-muted-foreground">Optional extras the traveller can add while booking. Their price is added to the booking total.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={() => onChange([...value, { name: "", image: "", description: "", price: 0, priceBasis: "person" }])}><Plus className="size-4" />Add add-on</Button>
          {extraAction}
        </div>
      </div>
      {value.length ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {value.map((addon, index) => (
            <div key={addon._id ?? `new-${index}`} className="space-y-3 rounded-xl border p-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-semibold text-muted-foreground">Add-on {index + 1}</p>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove add-on ${index + 1}`} onClick={() => onChange(value.filter((_, position) => position !== index))}><Trash2 className="size-4" /></Button>
              </div>
              <div><Label className="mb-1.5 block">Name *</Label><Input required maxLength={80} value={addon.name} onChange={(event) => update(index, { name: event.target.value })} placeholder="e.g. Airport transfer" /></div>
              <div className="grid grid-cols-2 gap-3">
                <div><Label className="mb-1.5 block">Price (₹) *</Label><Input required type="number" min={0} step="1" value={addon.price} onChange={(event) => update(index, { price: Number(event.target.value) })} /></div>
                <div><Label className="mb-1.5 block">Charged</Label><Select value={addon.priceBasis} onChange={(event) => update(index, { priceBasis: event.target.value })}>{PRICE_BASES.map((basis) => <option key={basis} value={basis}>{PRICE_BASIS_LABELS[basis]}</option>)}</Select></div>
              </div>
              <div><Label className="mb-1.5 block">Description</Label><Textarea rows={2} maxLength={500} value={addon.description} onChange={(event) => update(index, { description: event.target.value })} placeholder="What the traveller gets" /></div>
              <CloudinaryImageGallery label="Image" description="Shown on the booking form." multiple={false} images={addon.image ? [addon.image] : []} onChange={(images) => update(index, { image: images[0] ?? "" })} />
            </div>
          ))}
        </div>
      ) : <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground">No add-ons yet.</p>}
    </div>
  );
}

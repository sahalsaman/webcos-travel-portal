"use client";

import Image from "next/image";
import { Megaphone, Pencil, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/card";
import { DataTable } from "@/components/data-table";
import { EmptyState } from "@/components/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { OfferCardDrawer } from "@/components/tenant/offer-card-drawer";
import { TableRowActions } from "@/components/table-row-actions";
import type { OfferCardDTO } from "@/types";

const OFFER_FALLBACK = "https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=200&q=60";

export function OfferCardsSection({ offers }: { offers: OfferCardDTO[] }) {
  return <div className="space-y-6">
    <div className="flex items-center justify-between"><div><h2 className="text-xl font-bold">Banner Slides</h2><p className="text-muted-foreground">Manage the images and content shown in the homepage carousel</p></div><OfferCardDrawer /></div>
    {offers.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{ key: "banner", header: "Banner" }, { key: "target", header: "Target" }, { key: "order", header: "Order" }, { key: "status", header: "Status" }, { key: "actions", header: "Actions" }]} rows={offers.map((offer) => ({ id: String(offer._id), cells: [
      <div key="banner" className="p-4"><div className="flex items-center gap-3"><Image src={offer.images?.[0] || OFFER_FALLBACK} alt="" width={72} height={48} className="h-12 w-20 rounded-lg object-cover" /><div><p className="font-medium">{offer.title}</p><p className="line-clamp-1 text-xs text-muted-foreground">{offer.description}</p></div></div></div>,
      <div key="target" className="p-4 text-muted-foreground">{offer.countryCode} · {offer.href}</div>,
      <div key="order" className="p-4">{offer.sortOrder}</div>,
      <div key="status" className="p-4"><StatusBadge status={offer.status} /></div>,
      <div key="actions" className="p-4"><TableRowActions label="Banner slide actions" actions={[{ key: "edit", label: "Edit", icon: Pencil, render: (trigger) => <OfferCardDrawer offer={offer} trigger={trigger} /> }, { key: "delete", label: "Delete", icon: Trash2, destructive: true, api: `/api/offers/${offer._id}`, name: "Banner slide" }]} /></div>,
    ] }))} /></CardContent></Card> : <EmptyState icon={Megaphone} title="No banner slides yet" description="Create active slides for the homepage banner carousel." action={<OfferCardDrawer />} />}
  </div>;
}

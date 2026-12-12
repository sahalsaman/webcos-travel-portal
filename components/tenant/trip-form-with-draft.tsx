"use client";

import { useEffect, useState } from "react";
import { TripForm } from "@/components/tenant/trip-form";
import type { ActivityDTO, DestinationDTO, InventoryAssetDTO, SupplierDTO, TripDTO } from "@/types";

/** New package form; with ?draft=ai it starts from the AI draft left in sessionStorage by the AI package page. */
export function TripFormWithDraft(props: { destinations: DestinationDTO[]; suppliers: SupplierDTO[]; hotels: InventoryAssetDTO[]; vehicles: InventoryAssetDTO[]; activities: ActivityDTO[] }) {
  const [draft, setDraft] = useState<TripDTO | undefined>();
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("draft") !== "ai") return;
    void Promise.resolve().then(() => {
      try {
        const saved = sessionStorage.getItem("ai-package-draft");
        if (saved) setDraft(JSON.parse(saved) as TripDTO);
      } catch { /* ignore a broken draft */ }
    });
  }, []);
  return <>
    {draft ? <p className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm">This form is filled from your AI draft. Check the prices, hotels and activities, then create the package.</p> : null}
    <TripForm key={draft ? "draft" : "empty"} draft={draft} {...props} />
  </>;
}

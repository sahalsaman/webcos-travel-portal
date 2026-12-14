"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Ban, RotateCcw, Trash2 } from "lucide-react";
import { TableRowActions } from "@/components/table-row-actions";

export function PartnerActions({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function update(next: string) {
    setLoading(true);
    try {
      const res = await fetch(`/api/partners/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: next }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.message);
      toast.success(`Partner ${next}`);
      router.refresh();
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return <TableRowActions label="Partner actions" actions={[
    ...(status !== "approved" ? [{ key: "approve", label: "Approve", icon: Check, onClick: () => update("approved"), disabled: loading }] : []),
    status !== "suspended" ? { key: "suspend", label: "Suspend", icon: Ban, onClick: () => update("suspended"), disabled: loading } : { key: "reinstate", label: "Reinstate", icon: RotateCcw, onClick: () => update("approved"), disabled: loading },
    { key: "delete", label: "Delete", icon: Trash2, destructive: true, api: `/api/tenant/partners/${id}`, name: "Partner", confirmation: "Delete this partner? This is available only when it has no bookings." },
  ]} />;
}

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
PartnerActions.displayName = "PartnerActions";

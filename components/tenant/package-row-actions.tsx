"use client";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Copy, Trash2 } from "lucide-react";
import { TableRowActions } from "@/components/table-row-actions";
    async function request(url: string, method: string, errorMessage: string) {
      const response = await fetch(url, { method });
      const result = await response.json();

      if (!response.ok || !result.success)
        throw new Error(result.message || errorMessage);

      return result.data;
    }

    export function PackageRowActions({ id, title }: { id: string; title: string }) {
      const router = useRouter();

      async function duplicatePackage() {
        const data = await request(`/api/trips/${id}`, "POST", "Unable to duplicate package");
        toast.success("Package duplicated as a draft");
        router.push(`/inventory/packages/${data.id}/edit`);
        router.refresh();
      }

      return <TableRowActions label={`Actions for ${title}`} actions={[
        { key: "edit", label: "Edit", icon: Pencil, href: `/inventory/packages/${id}/edit` },
        { key: "duplicate", label: "Duplicate", icon: Copy, onClick: duplicatePackage },
        {
          key: "delete", label: "Delete", icon: Trash2, destructive: true,
          api: `/api/trips/${id}`, name: "Package",
          confirmation: `Delete "${title}"? This is available only when the package has no customer bookings.`,
        },
      ]} />;
    }


// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
PackageRowActions.displayName = "PackageRowActions";

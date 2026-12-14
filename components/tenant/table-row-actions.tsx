
"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/button";
import { RowActionMenu } from "@/components/data-table";

export type TableRowAction = {
  key: string;
  label: string;
  icon: LucideIcon;
  href?: string;
  api?: string;
  name?: string;
  confirmation?: string;
  onClick?: () => void | Promise<void>;
  loading?: boolean;
  disabled?: boolean;
  destructive?: boolean;
  hidden?: boolean;
  render?: (trigger: ReactNode) => ReactNode;
};

// Common API request
async function request(url: string, method: string, errorMessage: string) {
  const response = await fetch(url, { method });
  const result = await response.json();

  if (!response.ok || !result.success)
    throw new Error(result.message || errorMessage);

  return result.data;
}

// Common row action menu
export function TableRowActions({ label = "Row actions", actions }: {
  label?: string;
  actions: TableRowAction[];
}) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);

  async function handleAction(action: TableRowAction) {
    if (loading || action.disabled || action.loading) return;

    if (action.key === "delete" && action.api) {
      if (!window.confirm(action.confirmation || `Delete this ${action.name?.toLowerCase() || "item"}?`))
        return;
    }

    setLoading(action.key);

    try {
      if (action.key === "delete" && action.api) {
        await request(action.api, "DELETE", `Unable to delete ${action.name || "item"}`);
        toast.success(`${action.name || "Item"} deleted`);
        router.refresh();
      } else {
        await action.onClick?.();
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === "AbortError"))
        toast.error(error instanceof Error ? error.message : "Something went wrong");
    } finally {
      setLoading(null);
    }
  }

  return (
    <RowActionMenu label={label}>
      {actions.filter(action => !action.hidden).map(action => {
        const isLoading = loading === action.key || action.loading;
        const disabled = !!loading || action.disabled || action.loading;
        const Icon = isLoading ? Loader2 : action.icon;
        const content = <><Icon className={`size-4 ${isLoading ? "animate-spin" : ""}`} />{action.label}</>;
        const className = `w-full justify-start gap-2 ${action.destructive ? "text-destructive hover:bg-destructive/10 hover:text-destructive" : ""}`;
        const props = { variant: "ghost" as const, size: "sm" as const, className };

        const trigger = (
          <Button {...props} type="button" disabled={disabled} onClick={() => void handleAction(action)}>
            {content}
          </Button>
        );

        if (action.render && !disabled) {
          const renderedTrigger = <Button {...props} type="button">{content}</Button>;
          return <div key={action.key}>{action.render(renderedTrigger)}</div>;
        }

        if (action.href && !disabled)
          return <Button key={action.key} {...props} asChild><Link href={action.href}>{content}</Link></Button>;

        return <div key={action.key}>{trigger}</div>;
      })}
    </RowActionMenu>
  );
}

// Package actions


// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
TableRowActions.displayName = "TableRowActions";

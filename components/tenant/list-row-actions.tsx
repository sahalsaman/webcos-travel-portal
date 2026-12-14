"use client";

import { Pencil } from "lucide-react";
import { CampaignDrawer } from "@/components/campaign-drawer";
import { EmployeeDrawer } from "@/components/employee-drawer";
import { ExpenseDrawer } from "@/components/finance-record-drawers";
import { TableRowActions } from "@/components/table-row-actions";
import type { CampaignDTO, EmployeeDTO, ExpenseDTO } from "@/types";

export function CampaignRowActions({ campaign }: { campaign: CampaignDTO }) {
  return <TableRowActions label={`Actions for ${campaign.name}`} actions={[{ key: "edit", label: "Edit", icon: Pencil, render: (trigger) => <CampaignDrawer campaign={campaign} trigger={trigger} /> }]} />;
}

export function ExpenseRowActions({ expense }: { expense: ExpenseDTO }) {
  return <TableRowActions label={`Actions for ${expense.title}`} actions={[{ key: "edit", label: "Edit", icon: Pencil, render: (trigger) => <ExpenseDrawer expense={expense} trigger={trigger} /> }]} />;
}

export function EmployeeRowActions({ employee }: { employee: EmployeeDTO }) {
  return <TableRowActions label={`Actions for ${employee.name}`} actions={[{ key: "edit", label: "Edit", icon: Pencil, render: (trigger) => <EmployeeDrawer employee={employee} trigger={trigger} /> }]} />;
}

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
CampaignRowActions.displayName = "CampaignRowActions";

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
EmployeeRowActions.displayName = "EmployeeRowActions";

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
ExpenseRowActions.displayName = "ExpenseRowActions";

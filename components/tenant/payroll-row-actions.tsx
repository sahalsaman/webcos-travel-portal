"use client";

import { Download, Pencil } from "lucide-react";
import { PayrollDrawer } from "@/components/payroll-drawer";
import { TableRowActions } from "@/components/table-row-actions";
import type { EmployeeDTO, PayrollDTO } from "@/types";

export function PayrollRowActions({ payroll, employees }: { payroll: PayrollDTO; employees: EmployeeDTO[] }) {
  return <TableRowActions label="Payroll actions" actions={[
    { key: "edit", label: "Edit", icon: Pencil, render: (trigger) => <PayrollDrawer payroll={payroll} employees={employees} trigger={trigger} /> },
    { key: "download", label: "Download payslip", icon: Download, onClick: () => { window.open(`/api/tenant/payroll/${payroll._id}/payslip`, "_blank", "noopener,noreferrer"); } },
  ]} />;
}

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
PayrollRowActions.displayName = "PayrollRowActions";

"use client";

import { Pencil } from "lucide-react";
import { HrRecordDrawer } from "@/components/hr-record-drawer";
import { TableRowActions } from "@/components/table-row-actions";
import type { EmployeeDTO, HrTaskDTO, LeaveRequestDTO, PerformanceReviewDTO } from "@/types";

type RecordType = HrTaskDTO | LeaveRequestDTO | PerformanceReviewDTO;

export function HrRecordRowActions({ kind, record, employees }: { kind: "task" | "leave" | "performance"; record: RecordType; employees: EmployeeDTO[] }) {
  return <TableRowActions label="Row actions" actions={[{ key: "edit", label: "Edit", icon: Pencil, render: (trigger) => <HrRecordDrawer kind={kind} record={record} employees={employees} trigger={trigger} /> }]} />;
}

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
HrRecordRowActions.displayName = "HrRecordRowActions";

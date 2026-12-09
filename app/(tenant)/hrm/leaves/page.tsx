import { DataTable } from "@/components/data-table";
import { CalendarOff } from "lucide-react";
import { HrRecordDrawer } from "@/components/hr-record-drawer";
import { HrRecordRowActions } from "@/components/tenant/hr-record-row-actions";
import { HrmListFilters } from "@/components/hrm-list-filters";
import { SelfLeaveRequestDrawer } from "@/components/self-leave-request-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { listTenantEmployees, listTenantLeaveRequests } from "@/lib/dashboard";
import { LEAVE_REQUEST_STATUSES } from "@/lib/constants";
import { getHrmAccess } from "@/lib/hr-access";
import { formatDate } from "@/lib/utils";
import type { EmployeeDTO, LeaveRequestDTO } from "@/types";

export default async function Page({searchParams}:{searchParams:Promise<{search?:string;status?:string}>}) {
  const [{ canManage }, allRecords, employees, {search="",status=""}] = await Promise.all([
    getHrmAccess(), listTenantLeaveRequests() as Promise<LeaveRequestDTO[]>, listTenantEmployees() as Promise<EmployeeDTO[]>, searchParams,
  ]);
  const query=search.toLowerCase();
  const records=allRecords.filter((record)=>{const employee=typeof record.employee==="string"?"":`${record.employee.name} ${record.employee.email}`;return(!status||record.status===status)&&(!query||`${employee} ${record.type} ${record.reason}`.toLowerCase().includes(query))});
  return <div className="space-y-5">
    <div className="flex justify-between"><div><h2 className="text-xl font-bold">Leave Request</h2><p className="text-muted-foreground">Requests, approvals and leave history</p></div>{canManage ? <HrRecordDrawer kind="leave" employees={employees}/> : <SelfLeaveRequestDrawer/>}</div>
    <HrmListFilters search={search} status={status} statuses={LEAVE_REQUEST_STATUSES} placeholder="Search employee, leave type or reason..."/>
    {records.length ? <Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[...([["Employee","Type","Dates","Days","Reason","Status",...(canManage?["Action"]:[])].map((heading,index)=>({key: `leave-${index}`, header: <>{heading}</> , actionMenu:heading==="Action"?false:undefined}))].flat().filter(Boolean))]} rows={records.map((record)=>{const employee=typeof record.employee==="string"?null:record.employee;return {id:String(record._id),cells:[<div key="employee" className="p-4 font-medium">{employee?.name||"Employee"}</div>,<div key="type" className="p-4 capitalize">{record.type}</div>,<div key="dates" className="p-4">{formatDate(record.startDate)} – {formatDate(record.endDate)}</div>,<div key="days" className="p-4">{record.days}</div>,<div key="reason" className="max-w-xs p-4"><p className="line-clamp-2">{record.reason}</p></div>,<div key="status" className="p-4"><StatusBadge status={record.status}/></div>,...(canManage?[<div key="action" data-row-actions="" className="p-4"><HrRecordRowActions kind="leave" employees={employees} record={record}/></div>]:[])]}})} /></CardContent></Card> : <EmptyState icon={CalendarOff} title="No leave requests"/>}
  </div>;
}

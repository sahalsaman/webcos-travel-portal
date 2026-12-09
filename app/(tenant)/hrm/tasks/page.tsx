import { DataTable } from "@/components/data-table";
import { ListTodo } from "lucide-react";
import { HrRecordDrawer } from "@/components/hr-record-drawer";
import { HrRecordRowActions } from "@/components/tenant/hr-record-row-actions";
import { HrmListFilters } from "@/components/hrm-list-filters";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/badge";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { HR_TASK_STATUSES } from "@/lib/constants";
import { listTenantEmployees, listTenantHrTasks } from "@/lib/dashboard";
import { formatDate } from "@/lib/utils";
import type { EmployeeDTO, HrTaskDTO } from "@/types";

export default async function Page({searchParams}:{searchParams:Promise<{search?:string;status?:string}>}) {
  const [{search="",status=""},allRecords,employees]=await Promise.all([searchParams,listTenantHrTasks() as Promise<HrTaskDTO[]>,listTenantEmployees() as Promise<EmployeeDTO[]>]);
  const query=search.toLowerCase();
  const records=allRecords.filter((record)=>{const employee=typeof record.employee==="string"?"":`${record.employee.name} ${record.employee.email}`;return (!status||record.status===status)&&(!query||`${record.title} ${record.description} ${record.assignedBy} ${employee}`.toLowerCase().includes(query))});
  return <div className="space-y-5"><div className="flex justify-between"><div><h2 className="text-xl font-bold">Task Management</h2><p className="text-muted-foreground">Assign and monitor employee work</p></div><HrRecordDrawer kind="task" employees={employees}/></div><HrmListFilters search={search} status={status} statuses={HR_TASK_STATUSES} placeholder="Search task, employee or assigned by..."/>{records.length?<Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[...([["Task","Assigned To","Due","Priority","Assigned by","Status","Action"].map((heading)=>({key: "1918", header: <>{heading}</> , actionMenu:heading==="Action"?false:undefined}))].flat().filter(Boolean))]} rows={[...([records.map((record)=>{const employee=typeof record.employee==="string"?null:record.employee;return ({id:String(record._id),cells:[<div className="max-w-xs p-4"><p className="font-medium">{record.title}</p><p className="line-clamp-1 text-xs text-muted-foreground">{record.description}</p></div>,<div className="p-4">{employee?.name||"Employee"}</div>,<div className="p-4">{formatDate(record.dueDate)}</div>,<div className="p-4"><Badge variant={record.priority==="urgent"?"destructive":"secondary"}>{record.priority}</Badge></div>,<div className="p-4">{record.assignedBy||"—"}</div>,<div className="p-4"><StatusBadge status={record.status}/></div>,<div data-row-actions="" className="p-4"><HrRecordRowActions kind="task" employees={employees} record={record}/></div>]})})].flat().filter(Boolean))]} /></CardContent></Card>:<EmptyState icon={ListTodo} title={search||status?"No matching tasks":"No tasks assigned"}/>}</div>;
}

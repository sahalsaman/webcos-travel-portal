import { DataTable } from "@/components/data-table";
import { redirect } from "next/navigation";
import { TrendingUp } from "lucide-react";
import { HrRecordDrawer } from "@/components/hr-record-drawer";
import { HrRecordRowActions } from "@/components/tenant/hr-record-row-actions";
import { HrmListFilters } from "@/components/hrm-list-filters";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { listTenantEmployees, listTenantPerformanceReviews } from "@/lib/dashboard";
import { getHrmAccess } from "@/lib/hr-access";
import type { EmployeeDTO, PerformanceReviewDTO } from "@/types";

export default async function Page({searchParams}:{searchParams:Promise<{search?:string}>}) {
  const access=await getHrmAccess(); if(!access.canManage)redirect("/hrm");
  const[allRecords,employees,{search=""}]=await Promise.all([listTenantPerformanceReviews() as Promise<PerformanceReviewDTO[]>,listTenantEmployees() as Promise<EmployeeDTO[]>,searchParams]);
  const query=search.toLowerCase();
  const records=allRecords.filter((record)=>{const employee=typeof record.employee==="string"?"":`${record.employee.name} ${record.employee.email}`;return!query||`${employee} ${record.period} ${record.reviewer} ${record.feedback} ${record.goals} ${record.achievements}`.toLowerCase().includes(query)});
  return <div className="space-y-5"><div className="flex justify-between"><div><h2 className="text-xl font-bold">Performance</h2><p className="text-muted-foreground">Employee reviews, goals and feedback</p></div><HrRecordDrawer kind="performance" employees={employees}/></div><HrmListFilters search={search} placeholder="Search employee, reviewer, period or feedback..."/>{records.length?<Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[...([["Employee","Period","Score","Reviewer","Feedback","Status","Action"].map((heading)=>({key: "1932", header: <>{heading}</> , actionMenu:heading==="Action"?false:undefined}))].flat().filter(Boolean))]} rows={[...([records.map((record)=>{const employee=typeof record.employee==="string"?null:record.employee;return ({id:String(record._id),cells:[<div className="p-4 font-medium">{employee?.name||"Employee"}</div>,<div className="p-4">{record.period}</div>,<div className="p-4 font-bold">{record.score}/5</div>,<div className="p-4">{record.reviewer||"—"}</div>,<div className="max-w-xs p-4"><p className="line-clamp-2">{record.feedback}</p></div>,<div className="p-4"><StatusBadge status={record.status}/></div>,<div data-row-actions="" className="p-4"><HrRecordRowActions kind="performance" employees={employees} record={record}/></div>]})})].flat().filter(Boolean))]} /></CardContent></Card>:<EmptyState icon={TrendingUp} title={search?"No matching performance reviews":"No performance reviews"}/>}</div>;
}

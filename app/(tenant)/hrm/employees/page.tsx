
import { listTenantEmployees } from "@/lib/dashboard";
import { getHrmAccess } from "@/lib/hr-access";
import type { EmployeeDTO } from "@/types";
import { DataTable } from "@/components/data-table";
import Link from "next/link";
import { UsersRound } from "lucide-react";
import { EmployeeDrawer } from "@/components/employee-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { formatDate, formatINR } from "@/lib/utils";
import { HrmListFilters } from "@/components/hrm-list-filters";
import { EmployeeRowActions } from "@/components/tenant/list-row-actions";

export default async function HrmEmployeesPage({searchParams}:{searchParams:Promise<{search?:string}>}) {
  const[{canManage},allEmployees,{search=""}]=await Promise.all([getHrmAccess(),listTenantEmployees() as Promise<EmployeeDTO[]>,searchParams]);
  const query=search.toLowerCase();
  const employees=allEmployees.filter((employee)=>!query||`${employee.name} ${employee.email} ${employee.phone||""} ${employee.designation} ${employee.department}`.toLowerCase().includes(query));

  return <div className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Employees</h2><p className="text-muted-foreground">{canManage?"Manage team members, salaries and portal access":"Your employee profile"}</p></div>{canManage&&<EmployeeDrawer/>}</div>{<HrmListFilters search={search} placeholder="Search name, email, role or department..."/>}
    {employees.length?<Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{key:"employee",header:"Employee"},{key:"role",header:"Role"},...([canManage&&({key: "portal", header: <>Portal</>})].flat().filter(Boolean)),...([canManage&&({key: "salary", header: <>Salary</>})].flat().filter(Boolean)),{key:"joined",header:"Joined"},{key:"status",header:"Status"},...([canManage&&({key: "action", header: <>Action</>,actionMenu:false})].flat().filter(Boolean))]} rows={employees.map((employee)=>({id:String(employee._id),cells:[<div key="employee" className="p-4">{canManage?<Link href={`/hrm/employees/${employee._id}`} className="font-medium text-primary hover:underline">{employee.name}</Link>:<p className="font-medium">{employee.name}</p>}<p className="text-xs text-muted-foreground">{employee.email} · {employee.phone||"no phone"}</p></div>,<div key="role" className="p-4"><p>{employee.designation}</p><p className="text-xs text-muted-foreground">{employee.department}</p></div>,...(canManage?[<div key="portal" className="p-4"><p className="font-medium">{employee.portalAccess?"Enabled":"No access"}</p><p className="text-xs text-muted-foreground">{employee.portalAccess?`${employee.portalPages?.length||0} pages`:"—"}</p></div>,<div key="salary" className="p-4 font-medium">{formatINR(employee.salary)}</div>]:[]),<div key="joined" className="p-4">{employee.joinedAt?formatDate(employee.joinedAt):"—"}</div>,<div key="status" className="p-4"><StatusBadge status={employee.status}/></div>,...(canManage?[<div key="action" data-row-actions="" className="p-4"><EmployeeRowActions employee={employee}/></div>]:[])]}))} /></CardContent></Card>:<EmptyState icon={UsersRound} title="No employee profile" description={canManage?"Add your first internal team member.":"Your employee profile is not available."} action={canManage?<EmployeeDrawer/>:undefined}/>}</div>;
}

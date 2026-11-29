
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
import { TableRowActions } from "@/components/table-row-actions";
import { Pencil} from "lucide-react";

export default async function HrmEmployeesPage({searchParams}:{searchParams:Promise<{search?:string}>}) {
  const[{canManage},allEmployees,{search=""}]=await Promise.all([getHrmAccess(),listTenantEmployees() as Promise<EmployeeDTO[]>,searchParams]);
  const query=search.toLowerCase();
  const employees=allEmployees.filter((employee)=>!query||`${employee.name} ${employee.email} ${employee.phone||""} ${employee.designation} ${employee.department}`.toLowerCase().includes(query));

   function EmployeeRowActions({ employee }: { employee: EmployeeDTO }) {
  // const remove = useDelete(`/api/employees/${employee._id}`, "Employee");

  return <TableRowActions label="Employee actions" actions={[
    { key: "edit", label: "Edit", icon: Pencil, render: trigger => <EmployeeDrawer employee={employee} trigger={trigger} /> },
    // remove,
  ]} />;
}


  return <div className="space-y-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-bold">Employees</h2><p className="text-muted-foreground">{canManage?"Manage team members, salaries and portal access":"Your employee profile"}</p></div>{canManage&&<EmployeeDrawer/>}</div>{<HrmListFilters search={search} placeholder="Search name, email, role or department..."/>}
    {employees.length?<Card><CardContent className="overflow-x-auto p-0"><DataTable columns={[{key:"employee",header:"Employee"},{key:"role",header:"Role"},...([canManage&&({key: "1338", header: <>Portal</>})].flat().filter(Boolean)),...([canManage&&({key: "1382", header: <>Salary</>})].flat().filter(Boolean)),{key:"joined",header:"Joined"},{key:"status",header:"Status"},...([canManage&&({key: "1488", header: <>Action</>})].flat().filter(Boolean))]} rows={[...([employees.map((employee)=><tr key={employee._id} className="border-b border-border/50 hover:bg-secondary/40"><td className="p-4">{canManage?<Link href={`/hrm/employees/${employee._id}`} className="font-medium text-primary hover:underline">{employee.name}</Link>:<p className="font-medium">{employee.name}</p>}<p className="text-xs text-muted-foreground">{employee.email} · {employee.phone||"no phone"}</p></td><td className="p-4"><p>{employee.designation}</p><p className="text-xs text-muted-foreground">{employee.department}</p></td>{canManage&&<td className="p-4"><p className="font-medium">{employee.portalAccess?"Enabled":"No access"}</p><p className="text-xs text-muted-foreground">{employee.portalAccess?`${employee.portalPages?.length||0} pages`:"—"}</p></td>}{canManage&&<td className="p-4 font-medium">{formatINR(employee.salary)}</td>}<td className="p-4">{employee.joinedAt?formatDate(employee.joinedAt):"—"}</td><td className="p-4"><StatusBadge status={employee.status}/></td>{canManage&&<td className="p-4"><EmployeeRowActions employee={employee}/></td>}</tr>)].flat().filter(Boolean))]} /></CardContent></Card>:<EmptyState icon={UsersRound} title="No employee profile" description={canManage?"Add your first internal team member.":"Your employee profile is not available."} action={canManage?<EmployeeDrawer/>:undefined}/>}</div>;
}

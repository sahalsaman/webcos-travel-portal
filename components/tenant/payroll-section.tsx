import { DataTable } from "@/components/data-table";
import { WalletCards } from "lucide-react";
import { PayrollDrawer } from "@/components/payroll-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { formatDate, formatINR } from "@/lib/utils";
import type { EmployeeDTO, PayrollDTO } from "@/types";
import { PayrollRowActions } from "@/components/tenant/payroll-row-actions";
import { SalaryExpenseDrawer } from "@/components/tenant/salary-expense-drawer";

function employeeDetails(payroll: PayrollDTO) {
  return typeof payroll.employee === "string" ? null : payroll.employee;
}

function monthLabel(month: string) {
  const [year, value] = month.split("-").map(Number);
  return new Date(year, value - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
}

export function PayrollSection({ payroll, employees, canManage = true, filters }: { payroll: PayrollDTO[]; employees: EmployeeDTO[]; canManage?: boolean; filters?: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Employee Payroll</h2>
          <p className="text-muted-foreground">{payroll.length} payroll records</p>
        </div>
        {canManage && <div className="flex gap-2"><SalaryExpenseDrawer payroll={payroll} /><PayrollDrawer employees={employees} /></div>}
      </div>
      {filters}
      {payroll.length ? (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <DataTable columns={[{key:"employee",header:"Employee"},{key:"month",header:"Month"},{key:"salary",header:"Salary"},{key:"allowances",header:"Allowances"},{key:"deductions",header:"Deductions"},{key:"net-pay",header:"Net pay"},{key:"payment",header:"Payment"},{key:"status",header:"Status"},...([canManage && ({key: "2148", header: <>Action</>,actionMenu:false})].flat().filter(Boolean))]} rows={[...([payroll.map((item) => {
                  const employee = employeeDetails(item);
                  return (
                    <tr key={item._id} className="border-b border-border/50 hover:bg-secondary/40">
                      <td className="p-4"><p className="font-medium">{employee?.name ?? "Unknown employee"}</p><p className="text-xs text-muted-foreground">{employee?.designation ?? "—"}</p></td>
                      <td className="p-4">{monthLabel(item.month)}</td>
                      <td className="p-4">{formatINR(item.basicSalary)}</td>
                      <td className="p-4">{formatINR(item.allowances)}</td>
                      <td className="p-4">{formatINR(item.deductions)}</td>
                      <td className="p-4 font-bold">{formatINR(item.netPay)}</td>
                      <td className="p-4 text-muted-foreground"><p>{item.paymentDate ? formatDate(item.paymentDate) : "Not paid"}</p><p className="text-xs">{item.paymentReference || "—"}</p></td>
                      <td className="p-4"><StatusBadge status={item.status} /></td>
                      {canManage && <td className="p-4 text-right"><PayrollRowActions payroll={item} employees={employees} /></td>}
                    </tr>
                  );
                })].flat().filter(Boolean))]} />
          </CardContent>
        </Card>
      ) : (
        <EmptyState icon={WalletCards} title="No payroll records" description={canManage ? "Create monthly payroll records for employees." : "Your payroll records will appear here."} action={canManage ? <PayrollDrawer employees={employees} /> : undefined} />
      )}
    </div>
  );
}

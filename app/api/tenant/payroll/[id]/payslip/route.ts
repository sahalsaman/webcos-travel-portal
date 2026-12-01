import { connectDB } from "@/lib/db";
import { fail, handleError, requireApiRole } from "@/lib/api";
import { tenantModel } from "@/lib/tenant-db";
import Payroll from "@/models/Payroll";

type Ctx = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Ctx) {
  try {
    await requireApiRole(["tenant", "tenant_employee"]);
    await connectDB();
    const { id } = await params;
    const payroll = await (await tenantModel(Payroll)).findById(id).populate("employee", "name designation email").lean();
    if (!payroll) return fail("Payroll record not found", 404);
    const employee = typeof payroll.employee === "object" && payroll.employee ? payroll.employee as { name?: string; designation?: string; email?: string } : {};
    const amount = (value: number) => `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`;
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>Payslip ${payroll.month}</title><style>body{font-family:Arial,sans-serif;color:#102a56;padding:40px;max-width:720px;margin:auto}h1{margin:0}table{width:100%;border-collapse:collapse;margin-top:28px}td{padding:12px;border-bottom:1px solid #dbe4f0}.total{font-weight:bold;font-size:18px}</style></head><body><h1>Payslip</h1><p>${payroll.month} · ${employee.name ?? "Employee"}</p><p>${employee.designation ?? ""} ${employee.email ? `· ${employee.email}` : ""}</p><table><tr><td>Basic salary</td><td>${amount(payroll.basicSalary)}</td></tr><tr><td>Allowances</td><td>${amount(payroll.allowances)}</td></tr><tr><td>Deductions</td><td>− ${amount(payroll.deductions)}</td></tr><tr class="total"><td>Net pay</td><td>${amount(payroll.netPay)}</td></tr></table><p>Payment status: ${payroll.status}</p></body></html>`;
    return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Disposition": `attachment; filename="payslip-${payroll.month}.html"` } });
  } catch (error) { return handleError(error); }
}

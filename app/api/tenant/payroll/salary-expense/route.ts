import { z } from "zod";
import { connectDB } from "@/lib/db";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { tenantModel } from "@/lib/tenant-db";
import { shortId } from "@/lib/utils";
import Expense from "@/models/Expense";
import Payroll from "@/models/Payroll";

const bodySchema = z.object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/), payrollIds: z.array(z.string()).min(1), statuses: z.record(z.string(), z.enum(["draft", "processed", "paid"])) });

export async function POST(request: Request) {
  try {
    await requireApiRole(["tenant"]);
    const data = bodySchema.parse(await request.json());
    await connectDB();
    const PayrollModel = await tenantModel(Payroll);
    const ExpenseModel = await tenantModel(Expense);
    const payroll = await PayrollModel.find({ _id: { $in: data.payrollIds }, month: data.month }).populate("employee", "name").lean();
    if (payroll.length !== data.payrollIds.length) return fail("Some selected payroll records no longer match this month", 409);
    const reference = `PAYROLL-${data.month}`;
    if (await ExpenseModel.exists({ paymentReference: reference })) return fail("A salary expense has already been created for this month", 409);
    const total = payroll.reduce((sum, item) => sum + item.netPay, 0);
    await ExpenseModel.create({ expenseNumber: shortId("EXP-"), title: `Salary expense · ${data.month}`, category: "Salary", tenant: "Payroll", amount: total, expenseDate: new Date(`${data.month}-01T00:00:00.000Z`), status: "paid", paymentReference: reference, notes: `Payroll settlement for ${payroll.length} employee(s).` });
    await Promise.all(payroll.map((item) => PayrollModel.updateOne({ _id: item._id }, { $set: { status: data.statuses[String(item._id)] ?? "paid", paymentDate: new Date() } })));
    return ok({ total, payrollCount: payroll.length });
  } catch (error) { return handleError(error); }
}

import { getBusiness } from "@/lib/business";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { platformSubscriptionInvoiceModel } from "@/lib/platform-console";
import { businessInvoices, createPlatformOrder, platformPaymentConfig } from "@/lib/platform-billing";

/** Creates a Razorpay order on the PLATFORM account for the agency's latest unpaid invoice. */
export async function POST(_request: Request, context: RouteContext<"/api/tenant/billing/invoices/[id]/order">) {
  try {
    const user = await requireApiRole(["tenant"]);
    const { id } = await context.params;
    const business = await getBusiness();
    const invoice = (await businessInvoices(business)).find((item) => item._id === id);
    if (!invoice) return fail("Invoice not found", 404);
    if (invoice.status === "paid") return fail("This invoice is already paid", 409);
    if (!invoice.payable) return fail(invoice.includedIn ? `This amount is included in the ${invoice.includedIn} invoice. Pay that invoice instead.` : "This invoice cannot be paid online", 409);
    if (invoice.totalAmount <= 0) return fail("Nothing to pay on this invoice", 409);
    const order = await createPlatformOrder(invoice.totalAmount, invoice.number, { business: business.slug, invoice: invoice._id, month: invoice.month });
    const Invoice = await platformSubscriptionInvoiceModel();
    await Invoice.updateOne({ _id: id, business: business._id }, { $set: { razorpayOrderId: order.id } });
    return ok({
      keyId: platformPaymentConfig().keyId, orderId: order.id, amount: invoice.totalAmount, currency: "INR", invoiceNumber: invoice.number,
      prefill: { name: business.name, email: business.businessEmail || (user as { email?: string }).email || "", contact: business.businessPhone || "" },
    });
  } catch (error) {
    if (error instanceof Error && /not configured/.test(error.message)) return fail(error.message, 503);
    return handleError(error);
  }
}

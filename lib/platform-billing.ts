import crypto from "node:crypto";
import Razorpay from "razorpay";
import { businessModel, type BusinessRecord } from "@/lib/business";
import { platformSubscriptionInvoiceModel } from "@/lib/platform-console";
import { queueEmail } from "@/lib/brevo";
import { sendSubscriptionInvoiceEmail } from "@/lib/platform-emails";

/**
 * SaaS billing between the platform and an agency. Payments go to the
 * PLATFORM's Razorpay account (env), never to the agency's own Razorpay keys,
 * which are only for the agency's customers.
 */
export function platformPaymentConfig() {
  const keyId = process.env.PLATFORM_RAZORPAY_KEY_ID?.trim() || "";
  const keySecret = process.env.PLATFORM_RAZORPAY_KEY_SECRET?.trim() || "";
  return { keyId, keySecret, configured: Boolean(keyId && keySecret) };
}

export async function createPlatformOrder(amountRupees: number, receipt: string, notes: Record<string, string>) {
  const config = platformPaymentConfig();
  if (!config.configured) throw new Error("Online payment of subscription invoices is not configured yet. Please contact support.");
  const client = new Razorpay({ key_id: config.keyId, key_secret: config.keySecret });
  return client.orders.create({ amount: Math.round(amountRupees * 100), currency: "INR", receipt: receipt.slice(0, 40), notes });
}

export function verifyPlatformSignature(orderId: string, paymentId: string, signature: string) {
  const { keySecret } = platformPaymentConfig();
  if (!keySecret || !orderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac("sha256", keySecret).update(`${orderId}|${paymentId}`).digest("hex");
  return expected.length === signature.length && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
}

export const invoiceNumber = (slug: string, month: string) => `INV-${slug.toUpperCase().replace(/[^A-Z0-9]/g, "")}-${month.replace("-", "")}`;

export type BillingInvoice = {
  _id: string; month: string; number: string; plan: string; monthlyAmount: number; setupFee: number; carryForward: number; totalAmount: number;
  status: "pending" | "paid" | "overdue" | "cancelled"; generatedAt: string; paidAt: string | null; paymentMethod: string | null; razorpayPaymentId: string | null;
  /** Unpaid older invoice already included (carried forward) in a newer invoice. */
  includedIn: string | null; payable: boolean;
};

/**
 * Invoices of one business, newest first. Invoices are created by the platform
 * admin (Admin → Invoices); the agency only views and pays them. Only the
 * latest unpaid invoice is payable: it carries every older unpaid amount.
 */
export async function businessInvoices(business: BusinessRecord): Promise<BillingInvoice[]> {
  const Invoice = await platformSubscriptionInvoiceModel();
  const rows = await Invoice.find({ business: business._id }).sort({ month: -1 }).lean<Array<Record<string, unknown>>>();
  const latestUnpaid = rows.find((row) => row.status === "pending" || row.status === "overdue");
  return rows.map((row) => {
    const unpaid = row.status === "pending" || row.status === "overdue";
    const includedIn = unpaid && latestUnpaid && row !== latestUnpaid && String(row.month) < String(latestUnpaid.month) && Number(latestUnpaid.carryForward || 0) > 0 ? String(latestUnpaid.month) : null;
    return {
      _id: String(row._id), month: String(row.month), number: invoiceNumber(business.slug, String(row.month)), plan: String(row.plan || ""),
      monthlyAmount: Number(row.monthlyAmount || 0), setupFee: Number(row.setupFee || 0), carryForward: Number(row.carryForward || 0), totalAmount: Number(row.totalAmount || 0),
      status: row.status as BillingInvoice["status"], generatedAt: row.generatedAt ? new Date(row.generatedAt as Date).toISOString() : "", paidAt: row.paidAt ? new Date(row.paidAt as Date).toISOString() : null,
      paymentMethod: (row.paymentMethod as string) || null, razorpayPaymentId: (row.razorpayPaymentId as string) || null,
      includedIn, payable: Boolean(unpaid && row === latestUnpaid),
    };
  });
}

/** Marks an invoice paid (and the older unpaid invoices it carried forward). Idempotent. */
export async function markInvoicePaid(business: BusinessRecord, invoiceId: string, payment: { orderId: string; paymentId: string }) {
  const [Business, Invoice] = await Promise.all([businessModel(), platformSubscriptionInvoiceModel()]);
  const invoice = await Invoice.findOne({ _id: invoiceId, business: business._id }).lean<Record<string, unknown>>();
  if (!invoice) throw new Error("Invoice not found");
  if (invoice.status === "paid") return { alreadyPaid: true };
  if (invoice.razorpayOrderId !== payment.orderId) throw new Error("This payment does not belong to the invoice");
  const paidAt = new Date();
  await Invoice.updateOne({ _id: invoice._id, status: { $ne: "paid" } }, { $set: { status: "paid", paidAt, paymentMethod: "razorpay", razorpayPaymentId: payment.paymentId } });
  if (Number(invoice.carryForward || 0) > 0) {
    await Invoice.updateMany({ business: business._id, month: { $lt: invoice.month }, status: { $in: ["pending", "overdue"] } }, { $set: { status: "paid", paidAt, paymentMethod: "razorpay", razorpayPaymentId: payment.paymentId } });
  }
  const setupFee = Number(invoice.setupFee || 0);
  await Business.updateOne({ _id: business._id }, {
    $set: { ...(business.subscription?.status === "past_due" ? { "subscription.status": "active" } : {}), ...(setupFee ? { "subscription.setupPaidAt": paidAt } : {}) },
    ...(setupFee ? { $inc: { "subscription.setupPaidAmount": setupFee } } : {}),
  });
  const month = String(invoice.month);
  queueEmail(() => sendSubscriptionInvoiceEmail("paid", business, { month, number: invoiceNumber(business.slug, month), plan: String(invoice.plan || ""), monthlyAmount: Number(invoice.monthlyAmount || 0), setupFee, carryForward: Number(invoice.carryForward || 0), totalAmount: Number(invoice.totalAmount || 0) }));
  return { alreadyPaid: false };
}

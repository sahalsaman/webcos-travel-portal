import { getBusiness } from "@/lib/business";
import { handleError, ok, requireApiRole } from "@/lib/api";
import { businessInvoices, platformPaymentConfig } from "@/lib/platform-billing";

/** SaaS billing of the current agency (created by the platform admin): plan and invoices. Agency owner only. */
export async function GET() {
  try {
    await requireApiRole(["tenant"]);
    const business = await getBusiness();
    return ok({ subscription: business.subscription || null, invoices: await businessInvoices(business), onlinePayment: platformPaymentConfig().configured });
  } catch (error) { return handleError(error); }
}

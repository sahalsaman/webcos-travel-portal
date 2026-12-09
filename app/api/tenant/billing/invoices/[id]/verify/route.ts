import { z } from "zod";
import { getBusiness } from "@/lib/business";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { markInvoicePaid, verifyPlatformSignature } from "@/lib/platform-billing";

const bodySchema = z.object({ razorpay_order_id: z.string().min(1), razorpay_payment_id: z.string().min(1), razorpay_signature: z.string().min(1) });

/** Verifies the platform Razorpay signature and marks the invoice (and carried-forward invoices) paid. */
export async function POST(request: Request, context: RouteContext<"/api/tenant/billing/invoices/[id]/verify">) {
  try {
    await requireApiRole(["tenant"]);
    const { id } = await context.params;
    const body = bodySchema.parse(await request.json());
    if (!verifyPlatformSignature(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature)) return fail("Payment verification failed", 400);
    const business = await getBusiness();
    const result = await markInvoicePaid(business, id, { orderId: body.razorpay_order_id, paymentId: body.razorpay_payment_id });
    return ok({ paid: true, ...result });
  } catch (error) {
    if (error instanceof Error && /not found|does not belong/.test(error.message)) return fail(error.message, 404);
    return handleError(error);
  }
}

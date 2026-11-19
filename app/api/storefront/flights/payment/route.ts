import { callBenzyFlight } from "@/lib/benzy-flight";
import { fail, ok } from "@/lib/api";
import { getBusiness } from "@/lib/business";

export async function POST(request: Request) {
  try {
    await getBusiness();
    const { payment } = await request.json();
    if (!payment?.TransactionID || !payment?.TUI || !Number(payment?.NetAmount)) {
      return fail("A transaction reference, flight TUI, and live fare are required to collect payment", 422);
    }

    const result = await callBenzyFlight("start-pay", payment);
    return ok({ payment: result });
  } catch (error) {
    // StartPay replies with validation errors such as an expired transaction,
    // TUI mismatch, or an invalid supplier amount. Keep that safe message
    // visible to the payment screen instead of reducing it to a generic 500.
    return fail(error instanceof Error ? error.message : "Unable to process flight payment", 502);
  }
}

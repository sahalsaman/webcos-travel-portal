import { z } from "zod";
import { platformEmailAccount, sendTestEmail } from "@/lib/brevo";
import { renderEmail } from "@/lib/email-templates";
import { fail, handleError, ok } from "@/lib/api";
import { requireSuperAdmin } from "@/lib/super-admin";

/** Sends a test email with the platform Brevo key (BREVO_EMAIL_APIKEY) to the signed-in platform admin. */
export async function POST(request: Request) {
  try {
    const admin = await requireSuperAdmin();
    const body = await request.json().catch(() => ({}));
    const to = z.object({ to: z.string().trim().email().optional() }).parse(body).to || admin.email;
    const account = platformEmailAccount();
    if (!account) return fail("Set BREVO_EMAIL_APIKEY and BREVO_SENDER_EMAIL in the portal environment, then restart it", 422);
    if (!to) return fail("No recipient email", 422);
    const { html, text } = renderEmail({ brand: { name: account.sender.name || "Travels Portal" }, title: "Platform email is working", intro: "This test was sent with the platform Brevo key. Agency welcome, invoice and support emails use this account.", rows: [["Sender", `${account.sender.name} <${account.sender.email}>`]] });
    const result = await sendTestEmail(account, { to: { email: to }, subject: "Platform Brevo test", html, text, tags: ["test"] });
    if (!result.sent) return fail(`Brevo did not send the email: ${result.error || "unknown error"}`, 502);
    return ok({ to, messageId: result.messageId });
  } catch (error) {
    return handleError(error);
  }
}

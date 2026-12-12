import { getBusiness } from "@/lib/business";
import { agencyEmailAccount, sendTestEmail } from "@/lib/brevo";
import { agencyBrand } from "@/lib/booking-emails";
import { renderEmail } from "@/lib/email-templates";
import { fail, handleError, ok, requireApiRole } from "@/lib/api";
import { connectDB } from "@/lib/db";
import { tenantModel } from "@/lib/tenant-db";
import User from "@/models/User";

/** Sends a test email with the agency's saved Brevo settings to the signed-in owner. */
export async function POST() {
  try {
    const session = await requireApiRole(["tenant"]);
    await connectDB();
    const business = await getBusiness();
    const account = await agencyEmailAccount(business);
    if (!account) return fail("Save your Brevo API key and sender email first", 422);
    const me = await (await tenantModel(User)).findById(session.id).select("name email").lean<{ name?: string; email?: string }>();
    const to = me?.email || business.businessEmail;
    if (!to) return fail("Your account has no email address", 422);
    const { html, text } = renderEmail({ brand: agencyBrand(business), title: "Brevo is connected", intro: `This test email was sent from ${business.name} through your Brevo account. Booking emails to travellers will look like this.`, rows: [["Sender", `${account.sender.name} <${account.sender.email}>`], ["Copy sent to", account.copyTo || "—"]] });
    const result = await sendTestEmail(account, { to: { email: to, name: me?.name }, subject: `Test email from ${business.name}`, html, text, tags: ["test"] });
    if (!result.sent) return fail(`Brevo did not send the email: ${result.error || "unknown error"}`, 502);
    return ok({ to, messageId: result.messageId });
  } catch (error) {
    return handleError(error);
  }
}

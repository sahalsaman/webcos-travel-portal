import { after } from "next/server";
import { getBusiness, getBusinessCredentials, type BusinessRecord } from "@/lib/business";

/**
 * Transactional email through Brevo (https://developers.brevo.com/reference/sendtransacemail).
 *
 * - Agency email (bookings) uses the agency's own Brevo key and verified sender
 *   from Settings → Integrations. Without them nothing is sent — there is no
 *   fallback to the platform account.
 * - Platform email (welcome, invoices, support) uses the SaaS owner's key from
 *   the environment: BREVO_EMAIL_APIKEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME.
 *
 * Sending never throws into a booking or payment flow: failures are logged
 * (without the key) and reported as { sent: false }.
 */
const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";

export type EmailAddress = { email: string; name?: string };
export type EmailMessage = { to: EmailAddress | EmailAddress[]; subject: string; html: string; text?: string; replyTo?: EmailAddress; tags?: string[] };
export type EmailResult = { sent: boolean; skipped?: boolean; messageId?: string; error?: string };
type Account = { apiKey: string; sender: EmailAddress; copyTo?: string };

const isEmail = (value: unknown): value is string => typeof value === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

async function deliver(account: Account, message: EmailMessage): Promise<EmailResult> {
  const to = (Array.isArray(message.to) ? message.to : [message.to]).filter((recipient) => isEmail(recipient.email)).map((recipient) => ({ email: recipient.email.trim().toLowerCase(), ...(recipient.name ? { name: recipient.name.slice(0, 70) } : {}) }));
  if (!to.length) return { sent: false, skipped: true, error: "No valid recipient" };
  const copy = isEmail(account.copyTo) && !to.some((recipient) => recipient.email === account.copyTo!.toLowerCase()) ? [{ email: account.copyTo!.toLowerCase() }] : [];
  const response = await fetch(BREVO_ENDPOINT, {
    method: "POST",
    headers: { "api-key": account.apiKey, accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      sender: account.sender,
      to,
      ...(copy.length ? { bcc: copy } : {}),
      subject: message.subject.slice(0, 200),
      htmlContent: message.html,
      ...(message.text ? { textContent: message.text } : {}),
      ...(message.replyTo && isEmail(message.replyTo.email) ? { replyTo: message.replyTo } : {}),
      ...(message.tags?.length ? { tags: message.tags.slice(0, 5) } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  const body = await response.json().catch(() => null) as { messageId?: string; message?: string; code?: string } | null;
  if (!response.ok) throw new Error(body?.message || `Brevo returned ${response.status}`);
  return { sent: true, messageId: body?.messageId };
}

/** The agency's Brevo account, or null when it has not been set up. */
export async function agencyEmailAccount(business?: BusinessRecord): Promise<Account | null> {
  const credential = (await getBusinessCredentials(business)).find((item) => item.platform === "BREVO_EMAIL");
  const apiKey = credential?.apikey?.trim();
  const senderEmail = credential?.senderEmail?.trim();
  if (!apiKey || !isEmail(senderEmail)) return null;
  const agency = business ?? await getBusiness();
  return { apiKey, sender: { email: senderEmail, name: credential?.name?.trim() || agency.name }, copyTo: credential?.alertEmail?.trim() || undefined };
}

/** The SaaS owner's Brevo account from the environment, or null when not configured. */
export function platformEmailAccount(): Account | null {
  const apiKey = process.env.BREVO_EMAIL_APIKEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  if (!apiKey || !isEmail(senderEmail)) return null;
  return { apiKey, sender: { email: senderEmail, name: process.env.BREVO_SENDER_NAME?.trim() || "Travels Portal" } };
}

async function safely(kind: string, account: Account | null, message: EmailMessage): Promise<EmailResult> {
  if (!account) return { sent: false, skipped: true };
  try {
    return await deliver(account, message);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`[brevo] ${kind} email "${message.subject}" failed:`, reason);
    return { sent: false, error: reason };
  }
}

/** Email from the agency to a traveller. Skipped when the agency has no Brevo account. */
export async function sendAgencyEmail(message: EmailMessage, business?: BusinessRecord) {
  try {
    return await safely("agency", await agencyEmailAccount(business), message);
  } catch (error) {
    console.error("[brevo] agency email skipped:", error instanceof Error ? error.message : error);
    return { sent: false, error: "Email account unavailable" } satisfies EmailResult;
  }
}

/** Email from the SaaS platform (owner) to an agency. Skipped when the env key is missing. */
export function sendPlatformEmail(message: EmailMessage) {
  return safely("platform", platformEmailAccount(), message);
}

/** Sends one message and returns Brevo's error text, for the "Send test email" buttons. */
export async function sendTestEmail(account: Account | null, message: EmailMessage): Promise<EmailResult> {
  if (!account) return { sent: false, skipped: true, error: "Brevo is not set up" };
  try { return await deliver(account, message); } catch (error) { return { sent: false, error: error instanceof Error ? error.message : String(error) }; }
}

/** Sends after the response is finished, so email never slows down a booking, payment or admin action. */
export function queueEmail(task: () => Promise<unknown>) {
  const run = () => task().catch((error) => console.error("[brevo] queued email failed:", error instanceof Error ? error.message : error));
  try { after(run); } catch { void run(); }
}

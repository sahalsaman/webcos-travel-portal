import { sendPlatformEmail } from "@/lib/brevo";
import { formatMoney, renderEmail, type EmailBrand } from "@/lib/email-templates";

/**
 * Emails from the SaaS platform (owner) to agencies, sent with the platform's
 * Brevo key (BREVO_EMAIL_APIKEY). Skipped when it is not configured; never throws.
 */
type AgencyLike = { name: string; slug: string; hosts?: string[]; businessEmail?: string };

const platformBrand = (): EmailBrand => ({ name: process.env.BREVO_SENDER_NAME?.trim() || "Travels Portal", color: "#2563eb", email: process.env.BREVO_SENDER_EMAIL?.trim() });
export function portalUrl(agency: Pick<AgencyLike, "hosts">, path = "/") {
  const host = agency.hosts?.[0];
  if (!host) return "";
  const local = /localhost|\.test(:|$)|^127\./.test(host);
  return new URL(path, `${local ? "http" : "https"}://${host}`).toString();
}
const monthLabel = (month: string) => { const [year, number] = month.split("-").map(Number); return year && number ? new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, number - 1, 1))) : month; };

async function send(to: string | undefined, name: string, subject: string, content: Parameters<typeof renderEmail>[0], tag: string) {
  try {
    if (!to) return { sent: false, skipped: true };
    const { html, text } = renderEmail(content);
    return await sendPlatformEmail({ to: { email: to, name }, subject, html, text, tags: ["platform", tag] });
  } catch (error) {
    console.error("[platform-email]", tag, error instanceof Error ? error.message : error);
    return { sent: false };
  }
}

/** Welcome email to the owner of a newly provisioned agency. The password is never emailed. */
export function sendAgencyWelcomeEmail(agency: AgencyLike, owner: { name: string; email: string }) {
  const login = portalUrl(agency, "/login");
  return send(owner.email, owner.name, `Your ${agency.name} portal is ready`, {
    brand: platformBrand(),
    title: `Welcome, ${owner.name}!`,
    intro: `Your travel agency portal for ${agency.name} is ready. Sign in with this email address and the password your account manager shared with you.`,
    rows: [["Agency", agency.name], ["Portal", login.replace(/\/login$/, "")], ["Sign-in email", owner.email]],
    lines: ["Next steps: add your packages, connect Razorpay and Brevo under Settings → Integrations, and publish your website."],
    button: login ? { label: "Open your portal", url: login } : undefined,
  }, "welcome");
}

type InvoiceLike = { month: string; number: string; plan?: string; monthlyAmount?: number; setupFee?: number; carryForward?: number; totalAmount?: number };

export function sendSubscriptionInvoiceEmail(kind: "new" | "paid" | "overdue" | "cancelled", agency: AgencyLike, invoice: InvoiceLike) {
  const billing = portalUrl(agency, "/settings?section=billings");
  const copy = {
    new: { subject: `Invoice ${invoice.number} for ${monthLabel(invoice.month)}`, title: "Your new subscription invoice", intro: `Here is the ${monthLabel(invoice.month)} invoice for ${agency.name}. You can pay it online from Settings → Billings.` },
    paid: { subject: `Payment received · ${invoice.number}`, title: "Thank you for your payment", intro: `We've received the payment for invoice ${invoice.number}. Your subscription for ${agency.name} is active.` },
    overdue: { subject: `Invoice overdue · ${invoice.number}`, title: "Your invoice is overdue", intro: `Invoice ${invoice.number} for ${agency.name} is past due. Please pay it to keep your portal active.` },
    cancelled: { subject: `Invoice cancelled · ${invoice.number}`, title: "An invoice was cancelled", intro: `Invoice ${invoice.number} for ${agency.name} has been cancelled. No payment is needed for it.` },
  }[kind];
  const rows: Array<[string, string]> = [
    ["Invoice", invoice.number],
    ["Period", monthLabel(invoice.month)],
    ["Plan", invoice.plan ? invoice.plan.charAt(0).toUpperCase() + invoice.plan.slice(1) : ""],
    ["Monthly fee", invoice.monthlyAmount ? formatMoney(invoice.monthlyAmount) : ""],
    ["Setup fee", invoice.setupFee ? formatMoney(invoice.setupFee) : ""],
    ["Earlier unpaid amount", invoice.carryForward ? formatMoney(invoice.carryForward) : ""],
    [kind === "paid" ? "Amount paid" : "Total due", formatMoney(Number(invoice.totalAmount || 0))],
  ];
  return send(agency.businessEmail, agency.name, copy.subject, { brand: platformBrand(), ...copy, rows, button: billing && kind !== "cancelled" ? { label: kind === "paid" ? "View billing" : "Pay invoice", url: billing } : undefined }, `invoice-${kind}`);
}

type TicketLike = { _id?: unknown; subject: string; message?: string; status?: string; priority?: string; adminNotes?: string };

export function sendSupportTicketEmail(kind: "opened" | "updated", agency: AgencyLike, ticket: TicketLike) {
  const status = String(ticket.status || "open").replace(/_/g, " ");
  return send(agency.businessEmail, agency.name, `${kind === "opened" ? "Support ticket opened" : "Support ticket update"}: ${ticket.subject}`, {
    brand: platformBrand(),
    title: kind === "opened" ? "We've opened a support ticket" : "Your support ticket was updated",
    intro: kind === "opened" ? `A support ticket was opened for ${agency.name}. Our team will follow up with you.` : `There's an update on the support ticket for ${agency.name}.`,
    rows: [["Subject", ticket.subject], ["Status", status.charAt(0).toUpperCase() + status.slice(1)], ["Priority", ticket.priority ? ticket.priority.charAt(0).toUpperCase() + ticket.priority.slice(1) : ""]],
    lines: [ticket.message && kind === "opened" ? ticket.message : "", ticket.adminNotes && kind === "updated" ? `Note from our team: ${ticket.adminNotes}` : "", "Reply to this email to answer us."].filter(Boolean),
  }, `ticket-${kind}`);
}

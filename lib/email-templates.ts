/**
 * One simple, email-client-safe layout (tables, inline styles) used by every
 * transactional email. Values are escaped; only `button.url` and `logoUrl` are
 * used as links and must be http(s).
 */
export type EmailBrand = { name: string; logoUrl?: string; color?: string; siteUrl?: string; email?: string; phone?: string };
export type EmailContent = {
  brand: EmailBrand;
  preheader?: string;
  title: string;
  intro: string;
  rows?: Array<[string, string]>;
  lines?: string[];
  button?: { label: string; url: string };
  footer?: string;
};

export const escapeHtml = (value: unknown) => String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
const safeUrl = (value?: string) => value && /^https?:\/\//i.test(value) ? value : "";
const safeColor = (value?: string) => value && /^#[0-9a-f]{3,8}$/i.test(value) ? value : "#2563eb";

export const formatMoney = (amount: number, currency = "INR") => new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(amount) || 0);
export const formatDay = (value?: Date | string | null) => value ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value)) : "To be confirmed";

export function renderEmail(content: EmailContent) {
  const color = safeColor(content.brand.color);
  const logo = safeUrl(content.brand.logoUrl);
  const button = content.button && safeUrl(content.button.url) ? content.button : null;
  const rows = (content.rows ?? []).filter(([, value]) => value);
  const contact = [content.brand.email, content.brand.phone].filter(Boolean).map(escapeHtml).join(" · ");
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(content.title)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
<span style="display:none!important;opacity:0;color:transparent;height:0;width:0;overflow:hidden">${escapeHtml(content.preheader ?? content.intro)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0">
<tr><td style="background:${color};padding:20px 28px">${logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(content.brand.name)}" height="36" style="display:block;height:36px;max-width:200px;background:#ffffff;border-radius:6px;padding:4px">` : `<span style="color:#ffffff;font-size:20px;font-weight:bold">${escapeHtml(content.brand.name)}</span>`}</td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3">${escapeHtml(content.title)}</h1>
<p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#334155">${escapeHtml(content.intro)}</p>
${rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:12px;border-collapse:separate;margin:0 0 20px">${rows.map(([label, value], index) => `<tr><td style="padding:10px 14px;font-size:13px;color:#64748b;${index ? "border-top:1px solid #e2e8f0;" : ""}width:40%">${escapeHtml(label)}</td><td style="padding:10px 14px;font-size:14px;font-weight:bold;${index ? "border-top:1px solid #e2e8f0;" : ""}">${escapeHtml(value)}</td></tr>`).join("")}</table>` : ""}
${(content.lines ?? []).map((line) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.6;color:#334155">${escapeHtml(line)}</p>`).join("")}
${button ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 4px"><tr><td style="background:${color};border-radius:10px"><a href="${escapeHtml(button.url)}" style="display:inline-block;padding:12px 22px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none">${escapeHtml(button.label)}</a></td></tr></table>` : ""}
</td></tr>
<tr><td style="padding:18px 28px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;line-height:1.6;color:#64748b">${escapeHtml(content.footer ?? `Sent by ${content.brand.name}.`)}${contact ? `<br>${contact}` : ""}</td></tr>
</table></td></tr></table></body></html>`;
  const text = [content.title, "", content.intro, "", ...rows.map(([label, value]) => `${label}: ${value}`), ...(content.lines ?? []), ...(button ? ["", `${button.label}: ${button.url}`] : []), "", content.footer ?? `Sent by ${content.brand.name}.`].join("\n");
  return { html, text };
}

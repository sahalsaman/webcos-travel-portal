"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, CreditCard, Loader2, Receipt } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/card";

type Invoice = {
  _id: string; month: string; number: string; plan: string; monthlyAmount: number; setupFee: number; carryForward: number; totalAmount: number;
  status: "pending" | "paid" | "overdue" | "cancelled"; generatedAt: string; paidAt: string | null; paymentMethod: string | null; razorpayPaymentId: string | null;
  includedIn: string | null; payable: boolean;
};
type Billing = {
  subscription: { plan?: string; status?: string; amount?: number; setupFee?: number; setupPaidAmount?: number; startedAt?: string | null; renewsAt?: string | null; currency?: string } | null;
  invoices: Invoice[];
  onlinePayment: boolean;
};
type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (event: string, handler: (response: { error?: { description?: string } }) => void) => void };
declare global { interface Window { Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance } }

const money = (value = 0) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
const date = (value?: string | null) => (value ? new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" }).format(new Date(value)) : "—");
const monthLabel = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
const statusStyle: Record<string, string> = {
  paid: "bg-emerald-50 text-emerald-700 ring-emerald-200", pending: "bg-amber-50 text-amber-700 ring-amber-200",
  overdue: "bg-red-50 text-red-700 ring-red-200", cancelled: "bg-slate-100 text-slate-600 ring-slate-200",
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200", trial: "bg-sky-50 text-sky-700 ring-sky-200", past_due: "bg-red-50 text-red-700 ring-red-200",
};
const Pill = ({ value }: { value: string }) => <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ${statusStyle[value] || statusStyle.cancelled}`}>{value.replace("_", " ")}</span>;

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true);
  return new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

async function api<T>(path: string, init?: RequestInit) {
  const response = await fetch(path, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success) throw new Error(payload?.message || "Something went wrong");
  return payload.data as T;
}

export function BillingSettings() {
  const [billing, setBilling] = useState<Billing | null>(null);
  const [error, setError] = useState("");
  const [paying, setPaying] = useState<string | null>(null);

  const apply = useCallback((data: Billing) => { setBilling(data); setError(""); }, []);
  const load = useCallback(() => api<Billing>("/api/tenant/billing").then(apply).catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load billing")), [apply]);
  useEffect(() => {
    let active = true;
    api<Billing>("/api/tenant/billing").then((data) => { if (active) apply(data); }).catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Unable to load billing"); });
    return () => { active = false; };
  }, [apply]);

  async function pay(invoice: Invoice) {
    setPaying(invoice._id);
    try {
      const order = await api<{ keyId: string; orderId: string; amount: number; currency: string; invoiceNumber: string; prefill: Record<string, string> }>(`/api/tenant/billing/invoices/${invoice._id}/order`, { method: "POST" });
      if (!await loadRazorpay() || !window.Razorpay) throw new Error("Razorpay checkout could not be loaded");
      const checkout = new window.Razorpay({
        key: order.keyId, order_id: order.orderId, amount: Math.round(order.amount * 100), currency: order.currency,
        name: "Subscription", description: `${order.invoiceNumber} · ${monthLabel(invoice.month)}`, prefill: order.prefill, theme: { color: "#0d4f8b" },
        modal: { ondismiss: () => setPaying(null) },
        handler: async (response: RazorpayResponse) => {
          try {
            await api(`/api/tenant/billing/invoices/${invoice._id}/verify`, { method: "POST", body: JSON.stringify(response) });
            toast.success(`Payment received. ${order.invoiceNumber} is paid.`);
          } catch (reason) {
            toast.error(reason instanceof Error ? `${reason.message}. If money was debited, contact support with payment ID ${response.razorpay_payment_id}.` : "Payment verification failed");
          } finally { setPaying(null); await load(); }
        },
      });
      checkout.on("payment.failed", (response) => toast.error(response.error?.description || "Payment failed. You can try again."));
      checkout.open();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : "Payment could not be started");
      setPaying(null);
    }
  }

  if (error) return <Card><CardContent className="p-6 text-sm text-destructive">{error}</CardContent></Card>;
  if (!billing) return <Card><CardContent className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" />Loading billing…</CardContent></Card>;

  const sub = billing.subscription;
  const due = billing.invoices.find((invoice) => invoice.payable);
  const setupDue = Math.max(0, Number(sub?.setupFee || 0) - Number(sub?.setupPaidAmount || 0));

  return (
    <div className="space-y-6">
      <div className="grid gap-4">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><CreditCard className="size-5 text-primary" />Current plan</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div><p className="text-2xl font-bold">{sub?.plan || "No plan"}</p><p className="text-sm text-muted-foreground">{money(sub?.amount)} per month</p></div>
              {sub?.status ? <Pill value={sub.status} /> : null}
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="text-muted-foreground">Started</dt><dd className="font-medium">{date(sub?.startedAt)}</dd></div>
              <div><dt className="text-muted-foreground">Renews</dt><dd className="font-medium">{date(sub?.renewsAt)}</dd></div>
              <div><dt className="text-muted-foreground">Setup fee</dt><dd className="font-medium">{sub?.setupFee ? `${money(sub.setupFee)}${setupDue ? ` · ${money(setupDue)} due` : " · paid"}` : "—"}</dd></div>
            </dl>
            {due ? (
              <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${due.status === "overdue" ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"}`}>
                <div><p className="font-semibold">{money(due.totalAmount)} due · {monthLabel(due.month)}</p><p className="text-xs text-muted-foreground">{due.number}{due.carryForward ? ` · includes ${money(due.carryForward)} carried forward` : ""}</p></div>
                {billing.onlinePayment ? <Button onClick={() => void pay(due)} disabled={paying === due._id}>{paying === due._id ? <Loader2 className="size-4 animate-spin" /> : <CreditCard className="size-4" />}Pay now</Button>
                  : <p className="text-xs text-muted-foreground">Online payment is not enabled yet. Please contact support to pay.</p>}
              </div>
            ) : <p className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800"><CheckCircle2 className="size-4" />You have no outstanding invoices.</p>}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2"><Receipt className="size-5 text-primary" />Invoices</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {billing.invoices.length ? (
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b bg-muted/40 text-left text-xs uppercase text-muted-foreground"><tr><th className="px-4 py-3">Invoice</th><th className="px-4 py-3">Month</th><th className="px-4 py-3">Details</th><th className="px-4 py-3 text-right">Total</th><th className="px-4 py-3">Status</th><th className="px-4 py-3 text-right">Actions</th></tr></thead>
              <tbody>
                {billing.invoices.map((invoice) => (
                  <tr key={invoice._id} className="border-b last:border-0">
                    <td className="px-4 py-3 font-medium">{invoice.number}<p className="text-xs font-normal text-muted-foreground">Issued {date(invoice.generatedAt)}</p></td>
                    <td className="px-4 py-3">{monthLabel(invoice.month)}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{invoice.plan} {money(invoice.monthlyAmount)}{invoice.setupFee ? ` + setup ${money(invoice.setupFee)}` : ""}{invoice.carryForward ? ` + carried ${money(invoice.carryForward)}` : ""}</td>
                    <td className="px-4 py-3 text-right font-semibold">{money(invoice.totalAmount)}</td>
                    <td className="px-4 py-3"><Pill value={invoice.status} />{invoice.paidAt ? <p className="mt-1 text-xs text-muted-foreground">Paid {date(invoice.paidAt)}{invoice.paymentMethod === "razorpay" ? " online" : ""}</p> : invoice.includedIn ? <p className="mt-1 text-xs text-muted-foreground">Included in {monthLabel(invoice.includedIn)}</p> : null}</td>
                    <td className="px-4 py-3"><div className="flex justify-end gap-2">
                      {invoice.payable && billing.onlinePayment ? <Button size="sm" onClick={() => void pay(invoice)} disabled={paying === invoice._id}>{paying === invoice._id ? <Loader2 className="size-4 animate-spin" /> : null}Pay</Button> : null}
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="p-6 text-sm text-muted-foreground">No invoices yet.</p>}
        </CardContent>
      </Card>

    </div>
  );
}

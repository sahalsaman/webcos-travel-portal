"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Pencil, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/button";
import { Card, CardContent } from "@/components/card";
import { Input } from "@/components/input";

type DomainConfig = { domain?: string; cnameName?: string; cnameValue?: string; configuredAt?: Date | string | null };

export function SiteDomainConfig({ config, portalHost }: { config?: DomainConfig; portalHost: string }) {
  const router = useRouter();
  const configured = Boolean(config?.domain && config?.cnameName && config?.cnameValue && config?.configuredAt);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    try {
      const response = await fetch("/api/tenant/site-domain", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ domain: form.get("domain"), cnameName: form.get("cnameName"), cnameValue: form.get("cnameValue") }) });
      const result = await response.json() as { success?: boolean; message?: string };
      if (!response.ok || !result.success) throw new Error(result.message || "Unable to save domain configuration");
      setEditing(false); router.refresh();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save domain configuration"); }
    finally { setBusy(false); }
  }

  return <Card><CardContent className="space-y-5 p-6">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-lg font-bold">Domain configuration</h2><p className="mt-1 text-sm text-muted-foreground">Point your custom domain with a CNAME record, then save the configuration.</p></div><Button type="button" variant="outline" size="sm" onClick={() => { setEditing(true); setError(""); }}><Pencil />Edit</Button></div>
    <div className={`flex items-center gap-2 rounded-lg border p-3 text-sm ${configured ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "bg-secondary/30 text-muted-foreground"}`}>{configured ? <><CheckCircle2 className="size-5 shrink-0" /><span><b>Configuration saved.</b> Your CNAME details are ready for DNS verification.</span></> : <span>Not configured yet.</span>}</div>
    <form onSubmit={save} className="grid gap-4 md:grid-cols-2">
      <label className="block text-sm font-medium md:col-span-2">Custom domain<Input disabled={!editing || busy} required name="domain" defaultValue={config?.domain || ""} placeholder="www.example.com" className="mt-1" /></label>
      <label className="block text-sm font-medium">CNAME host / name<Input disabled={!editing || busy} required name="cnameName" defaultValue={config?.cnameName || "www"} placeholder="www" className="mt-1" /></label>
      <label className="block text-sm font-medium">CNAME target / value<Input disabled={!editing || busy} required name="cnameValue" defaultValue={config?.cnameValue || portalHost} placeholder={portalHost} className="mt-1" /></label>
      <p className="text-xs text-muted-foreground md:col-span-2">In your domain provider, create a CNAME record using the host and target above. DNS updates can take up to 24 hours.</p>
      {error && <p role="alert" className="text-sm text-destructive md:col-span-2">{error}</p>}
      {editing && <div className="flex justify-end gap-2 md:col-span-2"><Button type="button" variant="outline" disabled={busy} onClick={() => { setEditing(false); setError(""); }}>Cancel</Button><Button disabled={busy}><Save />{busy ? "Saving…" : "Save configuration"}</Button></div>}
    </form>
  </CardContent></Card>;
}

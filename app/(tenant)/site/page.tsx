import Link from "next/link";
import { Globe, LayoutTemplate, Settings2 } from "lucide-react";
import { Card, CardContent } from "@/components/card";
import { OfferCardsSection } from "@/components/tenant/offer-cards-section";
import { SiteDomainConfig } from "@/components/tenant/site-domain-config";
import { getBusiness } from "@/lib/business";
import { listTenantOfferCards } from "@/lib/dashboard";
import type { OfferCardDTO } from "@/types";

const tabs = ["overview", "domain", "templates", "details", "banner"] as const;
const names = { overview: "Overview", domain: "Domain config", templates: "Site templates", details: "Site details", banner: "Banner" };

export default async function SitePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const tab = (await searchParams).tab;
  const active = tabs.includes(tab as typeof tabs[number]) ? tab as typeof tabs[number] : "overview";
  const business = await getBusiness();
  const offers = active === "banner" ? await listTenantOfferCards() as OfferCardDTO[] : [];
  const portalHost = new URL(business.siteUrl).host;
  const domain = business.domainConfig?.domain || portalHost;
  const siteType = "Pre-built website";

  return <div className="space-y-6">
    <div><h1 className="text-2xl font-bold">Site</h1><p className="text-muted-foreground">Manage your travel website, domain and homepage content.</p></div>
    <Card><CardContent className="flex gap-2 overflow-x-auto p-2">{tabs.map((item) => <Link key={item} href={`/site?tab=${item}`} className={`min-w-max rounded-lg px-4 py-2.5 text-sm font-semibold ${active === item ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary"}`}>{names[item]}</Link>)}</CardContent></Card>
    {active === "overview" && <div className="grid gap-4 md:grid-cols-2">
      <Info icon={Globe} title="Domain" value={domain} detail={business.domainConfig?.configuredAt ? "Custom domain configuration saved" : "Using your Voibee portal domain"} />
      <Info icon={LayoutTemplate} title="Site type" value={siteType} detail="Choose a template and customize your homepage content." />
    </div>}
    {active === "domain" && <SiteDomainConfig config={business.domainConfig} portalHost={portalHost} />}
    {active === "templates" && <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{["Explorer", "Coastal", "Luxury", "Adventure", "Minimal"].map((name, index) => <Card key={name}><CardContent className="p-5"><div className={`h-24 rounded-lg ${["bg-sky-100", "bg-amber-100", "bg-violet-100", "bg-emerald-100", "bg-slate-100"][index]}`} /><h2 className="mt-4 font-bold">{name}</h2><p className="mt-1 text-sm text-muted-foreground">Responsive travel website layout.</p><span className="mt-3 inline-block rounded-full bg-secondary px-2 py-1 text-xs">Available</span></CardContent></Card>)}</div>}
    {active === "details" && <Card><CardContent className="space-y-3 p-6"><h2 className="text-lg font-bold">Site details</h2><p><b>Business:</b> {business.name}</p><p><b>Website:</b> {business.siteUrl}</p><p><b>Brand colour:</b> {business.primaryColor}</p><Link href="/settings?section=profile" className="inline-flex items-center gap-2 text-sm font-semibold text-primary"><Settings2 className="size-4" />Edit business profile</Link></CardContent></Card>}
    {active === "banner" && <OfferCardsSection offers={offers} />}
  </div>;
}

function Info({ icon: Icon, title, value, detail }: { icon: typeof Globe; title: string; value: string; detail: string }) {
  return <Card><CardContent className="p-5"><Icon className="size-5 text-primary" /><p className="mt-3 text-sm text-muted-foreground">{title}</p><p className="mt-1 font-bold">{value}</p><p className="mt-1 text-sm text-muted-foreground">{detail}</p></CardContent></Card>;
}

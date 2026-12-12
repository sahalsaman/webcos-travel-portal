import Link from "next/link";
import { FileText, PlugZap, Settings, UserRound, Receipt } from "lucide-react";
import { connectDB } from "@/lib/db";
import { getSettings } from "@/models/Settings";
import { serialize } from "@/lib/utils";
import { SettingsForm } from "@/components/tenant/settings-form";
import { Card, CardContent } from "@/components/card";
import { ProfileSettings } from "@/components/tenant/profile-settings";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { getCurrentUser } from "@/lib/session";
import { QuotationSettingsForm } from "@/components/tenant/quotation-settings-form";
import { IntegrationSettingsForm } from "@/components/tenant/integration-settings-form";
import { BookingPdfSettingsForm } from "@/components/tenant/booking-pdf-settings-form";
import { getBusiness, getBusinessCredentials } from "@/lib/business";
import { BillingSettings } from "@/components/tenant/billing-settings";

const SETTINGS_SECTIONS = [
  { key: "profile", label: "Profile", icon: UserRound },
  { key: "platform", label: "Platform Configuration", icon: Settings },
  { key: "templates", label: "Templates", icon: FileText },
  { key: "integrations", label: "Integrations", icon: PlugZap },
  { key: "billings", label: "Billings", icon: Receipt },
] as const;

type SettingsSection = (typeof SETTINGS_SECTIONS)[number]["key"];
type SearchParams = Record<string, string | string[] | undefined>;

function str(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}
function sectionFromParams(params: SearchParams): SettingsSection {
  const section = str(params.section);
  return SETTINGS_SECTIONS.some((item) => item.key === section)
    ? section as SettingsSection
    : "profile";
}

export default async function TenantSettingsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const activeSection = sectionFromParams(params);
  const user = await getCurrentUser();
  const isTenantOwner = user?.role === "tenant";

  let settings = { ...DEFAULT_SETTINGS };
  try {
    await connectDB();
    settings = serialize(await getSettings());
  } catch {
    /* fall back to defaults if DB unavailable */
  }

  const business = activeSection === "profile" || activeSection === "integrations" ? await getBusiness() : null;
  const integrations = activeSection === "integrations" && business && isTenantOwner ? await getBusinessCredentials(business) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
      </div>

      <SettingsNav activeSection={activeSection} isTenantOwner={isTenantOwner} />

      {activeSection === "platform" ? (
        <SettingsForm
          settings={{
            defaultCommission: settings.defaultCommission,
            platformFeePercent: settings.platformFeePercent,
            platformFeeFlat: settings.platformFeeFlat,
            minWithdrawal: settings.minWithdrawal,
            currency: settings.currency,
          }}
        />
      ) : null}


      {activeSection === "templates" ? (
        <> <BookingPdfSettingsForm settings={{ bookingPdfTheme: settings.bookingPdfTheme, bookingPdfColor: settings.bookingPdfColor }} />
          <QuotationSettingsForm settings={{
            quotationTerms: settings.quotationTerms,
            quotationPolicy: settings.quotationPolicy,
            quotationImportantInformation: settings.quotationImportantInformation,
            quotationOtherInformation: settings.quotationOtherInformation,
            quotationTheme: settings.quotationTheme,
            quotationColor: settings.quotationColor,
          }} />
        </>

      ) : null}


      {activeSection === "integrations" && isTenantOwner ? <IntegrationSettingsForm webhookUrl={new URL("/api/payments/razorpay/webhook", process.env.NEXT_PUBLIC_APP_URL || business?.siteUrl || "http://localhost:3001").toString()} credentials={integrations.map((credential) => ({ ...credential, name: credential.name ?? "", apikey: "", secretKey: "", url: credential.url ?? "", webhookSecret: "", signatureKey: "", alertEmail: credential.alertEmail ?? "", senderEmail: credential.senderEmail ?? "", hasApiKey: Boolean(credential.apikey) }))} /> : null}
      {activeSection === "integrations" && !isTenantOwner ? <Card><CardContent className="p-6 text-sm text-muted-foreground">Only the agency owner can view or change integration credentials.</CardContent></Card> : null}

      {activeSection === "billings" && isTenantOwner ? <BillingSettings /> : null}
      {activeSection === "billings" && !isTenantOwner ? <Card><CardContent className="p-6 text-sm text-muted-foreground">Only the agency owner can view subscription billing.</CardContent></Card> : null}

      {activeSection === "profile" && business ? <ProfileSettings user={serialize(user ?? {})} business={serialize(business)} /> : null}
    </div>
  );
}

function SettingsNav({ activeSection, isTenantOwner }: { activeSection: SettingsSection; isTenantOwner: boolean }) {
  return (
    <Card>
      <CardContent className="flex gap-2 overflow-x-auto p-2">
        {SETTINGS_SECTIONS.filter((item) => item.key !== "integrations" || isTenantOwner).map((item) => {
          const Icon = item.icon;
          const active = item.key === activeSection;

          return (
            <Link
              key={item.key}
              href={"/settings?section=" + item.key}
              className={
                "flex min-w-max items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors " +
                (active
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:bg-secondary hover:text-foreground")
              }
            >
              <Icon className="size-4" />
              {item.label}
            </Link>
          );
        })}
      </CardContent>
    </Card>
  );
}


import Link from "next/link";
import { FileText, Megaphone, PlugZap, Settings, UserRound } from "lucide-react";
import { connectDB } from "@/lib/db";
import { getSettings } from "@/models/Settings";
import { serialize } from "@/lib/utils";
import { SettingsForm } from "@/components/tenant/settings-form";
import { Card, CardContent } from "@/components/card";
import { ProfileSettings } from "@/components/tenant/profile-settings";
import { DEFAULT_SETTINGS } from "@/lib/constants";
import { getCurrentUser } from "@/lib/session";
import { listTenantOfferCards } from "@/lib/dashboard";
import type { OfferCardDTO } from "@/types";
import { QuotationSettingsForm } from "@/components/tenant/quotation-settings-form";
import { IntegrationSettingsForm } from "@/components/tenant/integration-settings-form";
import { BookingPdfSettingsForm } from "@/components/tenant/booking-pdf-settings-form";
import { getBusiness, getBusinessCredentials } from "@/lib/business";
import { OfferCardsSection } from "@/components/tenant/offer-cards-section";

const SETTINGS_SECTIONS = [
  { key: "profile", label: "Profile", icon: UserRound },
  { key: "platform", label: "Platform Configuration", icon: Settings },
  { key: "templates", label: "Templates", icon: FileText },
  { key: "offers", label: "Banner Slides", icon: Megaphone },
  { key: "integrations", label: "Integrations", icon: PlugZap },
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

  let settings = { ...DEFAULT_SETTINGS };
  try {
    await connectDB();
    settings = serialize(await getSettings());
  } catch {
    /* fall back to defaults if DB unavailable */
  }

  const offers = activeSection === "offers" ? await listTenantOfferCards() : [];
  const business = activeSection === "profile" || activeSection === "integrations" ? await getBusiness() : null;
  const integrations = activeSection === "integrations" && business ? await getBusinessCredentials(business) : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Settings</h1>
      </div>

      <SettingsNav activeSection={activeSection} />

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

      {activeSection === "offers" ? <OfferCardsSection offers={offers as OfferCardDTO[]} /> : null}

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


      {activeSection === "integrations" ? <IntegrationSettingsForm webhookUrl={new URL("/api/payments/razorpay/webhook", process.env.NEXT_PUBLIC_APP_URL || business?.siteUrl || "http://localhost:3001").toString()} credentials={integrations.map((credential) => ({ ...credential, name: credential.name ?? "", apikey: credential.apikey ?? "", secretKey: credential.secretKey ?? "", url: credential.url ?? "", webhookSecret: credential.webhookSecret ?? "", alertEmail: credential.alertEmail ?? "" }))} /> : null}

      {activeSection === "profile" && business ? <ProfileSettings user={serialize(user ?? {})} business={serialize(business)} /> : null}
    </div>
  );
}

function SettingsNav({ activeSection }: { activeSection: SettingsSection }) {
  return (
    <Card>
      <CardContent className="flex gap-2 overflow-x-auto p-2">
        {SETTINGS_SECTIONS.map((item) => {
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


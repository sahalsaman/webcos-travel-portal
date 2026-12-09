import { DataTable } from "@/components/data-table";
import Link from "next/link";
import { Megaphone, UsersRound } from "lucide-react";
import { CampaignDrawer } from "@/components/campaign-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { listTenantCampaigns } from "@/lib/dashboard";
import { formatDate, formatINR } from "@/lib/utils";
import type { CampaignDTO } from "@/types";
import { CampaignRowActions } from "@/components/tenant/list-row-actions";

export default async function TenantCampaignsPage() {
  const campaigns = (await listTenantCampaigns()) as CampaignDTO[];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Marketing Campaigns</h1>
          <p className="text-muted-foreground">{campaigns.length} total campaigns</p>
        </div>
        <CampaignDrawer />
      </div>

      {campaigns.length ? (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <DataTable columns={[{key:"campaign",header:"Campaign"},{key:"channel",header:"Channel"},{key:"audience",header:"Audience"},{key:"schedule",header:"Schedule"},{key:"budget-spent",header:"Budget / Spent"},{key:"leads",header:"Leads"},{key:"status",header:"Status"},{key:"action",header:"Action",actionMenu:false}]} rows={[...([campaigns.map((campaign) => (
                  ({id:String(campaign._id),cells:[<div className="p-4"><p className="font-medium">{campaign.name}</p><p className="text-xs text-muted-foreground">{campaign.owner || "No owner assigned"}</p></div>,<div className="p-4">{campaign.channel}</div>,<div className="max-w-56 p-4 text-muted-foreground"><p className="line-clamp-2">{campaign.targetAudience}</p></div>,<div className="p-4 text-muted-foreground"><p>{formatDate(campaign.startDate)}</p><p className="text-xs">to {campaign.endDate ? formatDate(campaign.endDate) : "Open ended"}</p></div>,<div className="p-4"><p className="font-medium">{formatINR(campaign.budget)}</p><p className="text-xs text-muted-foreground">Spent {formatINR(campaign.spent)}</p></div>,<div className="p-4"><Link href={`/lms/leads?campaign=${campaign._id}`} className="inline-flex items-center gap-1 font-medium text-primary hover:underline"><UsersRound className="size-4" />{campaign.leadCount ?? 0}</Link></div>,<div className="p-4"><StatusBadge status={campaign.status} /></div>,<div data-row-actions="" className="p-4 text-right"><CampaignRowActions campaign={campaign} /></div>]})
                ))].flat().filter(Boolean))]} />
          </CardContent>
        </Card>
      ) : (
        <EmptyState icon={Megaphone} title="No campaigns yet" description="Create campaigns to plan channels, audiences, schedules, and budgets." action={<CampaignDrawer />} />
      )}
    </div>
  );
}

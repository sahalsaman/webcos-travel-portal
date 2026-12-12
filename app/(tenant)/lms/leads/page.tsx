
"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Filter,
  RotateCcw,
  Search,
  UserRoundSearch,
  Loader2,
} from "lucide-react";

import { LeadDrawer } from "@/components/lead-drawer";
import { QuotationDrawer } from "@/components/quotation-drawer";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/button";
import { Card, CardContent } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Select } from "@/components/select";
import { DataTable } from "@/components/data-table";

import { cn, formatDate, formatINR } from "@/lib/utils";
import type { CampaignDTO, LeadDTO } from "@/types";
import { LeadRowActions } from "@/components/record-row-actions";

const sourceOptions = [
  "Website",
  "Marketing Campaign",
  "WhatsApp",
  "Phone",
  "Walk-in",
] as const;

const statuses = [
  "new",
  "contacted",
  "qualified",
  "quoted",
  "won",
  "lost",
] as const;

type LeadStatus = (typeof statuses)[number];

const statusStyles: Record<LeadStatus, string> = {
  new: "border-red-200 bg-red-50 text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200",
  contacted:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100",
  qualified:
    "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-100",
  quoted:
    "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-100",
  won: "border-green-200 bg-green-50 text-green-700 dark:border-green-500/30 dark:bg-green-500/10 dark:text-green-100",
  lost: "border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-500/30 dark:bg-slate-500/10 dark:text-slate-200",
};

export default function LeadsPage() {
  const searchParams = useSearchParams();
  const campaignId = searchParams.get("campaign") || undefined;

  const [leads, setLeads] = useState<LeadDTO[]>([]);
  const [campaigns, setCampaigns] = useState<CampaignDTO[]>([]);
  const [loading, setLoading] = useState(true);
  // Bumped when a lead/quotation drawer saves, so the client-loaded list refetches.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((value) => value + 1);
    window.addEventListener("tenant:data-changed", bump);
    return () => window.removeEventListener("tenant:data-changed", bump);
  }, []);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  const [source, setSource] = useState("all");
  const [search, setSearch] = useState("");

  const [visibleStatuses, setVisibleStatuses] = useState<
    Set<string>
  >(() => new Set(statuses));

  // Fetch leads and campaigns
  useEffect(() => {
    const controller = new AbortController();

    async function fetchData() {
      try {
        setLoading(true);
        setError("");

        const leadsUrl = campaignId
          ? `/api/leads?campaign=${encodeURIComponent(campaignId)}`
          : "/api/leads";

        const [leadsResponse, campaignsResponse] =
          await Promise.all([
            fetch(leadsUrl, {
              signal: controller.signal,
              cache: "no-store",
            }),
            fetch("/api/campaigns", {
              signal: controller.signal,
              cache: "no-store",
            }),
          ]);

        if (!leadsResponse.ok) {
          throw new Error("Failed to fetch leads");
        }

        // Campaigns are optional: staff without campaign access still see their leads.
        const [leadsData, campaignsData] = await Promise.all([
          leadsResponse.json(),
          campaignsResponse.ok ? campaignsResponse.json() : Promise.resolve([]),
        ]);

        // API routes return { success, data }, rather than a bare array.
        const leadRows = Array.isArray(leadsData) ? leadsData : leadsData.data;
        const campaignRowsRaw = Array.isArray(campaignsData) ? campaignsData : campaignsData?.data;
        const campaignRows = Array.isArray(campaignRowsRaw) ? campaignRowsRaw : [];
        if (!Array.isArray(leadRows)) {
          throw new Error(leadsData.message || "Invalid leads response");
        }

        if (!controller.signal.aborted) {
          setLeads(leadRows);
          setCampaigns(campaignRows);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setError(
            error instanceof Error
              ? error.message
              : "Something went wrong"
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    fetchData();

    return () => controller.abort();
  }, [campaignId, retry, version]);

  const campaign = campaigns.find(
    (item) => item._id === campaignId
  );

  // Filter leads
  const filteredLeads = useMemo(() => {
    const query = search.trim().toLowerCase();

    return leads.filter((lead) => {
      if (source !== "all" && lead.source !== source) {
        return false;
      }

      if (!visibleStatuses.has(lead.status)) {
        return false;
      }

      if (!query) {
        return true;
      }

      const campaignName =
        lead.campaign && typeof lead.campaign === "object"
          ? lead.campaign.name
          : "";

      const quotationNumber =
        lead.quotation && typeof lead.quotation === "object"
          ? lead.quotation.quotationNumber
          : "";

      return [
        lead.leadNumber,
        lead.customerName,
        lead.email,
        lead.phone,
        lead.destination,
        lead.source,
        lead.assignedTo,
        campaignName,
        quotationNumber,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(query);
    });
  }, [leads, search, source, visibleStatuses]);

  const changed =
    Boolean(search.trim()) ||
    source !== "all" ||
    visibleStatuses.size !== statuses.length;

  function toggleStatus(status: LeadStatus) {
    setVisibleStatuses((current) => {
      const next = new Set(current);

      if (next.has(status)) {
        next.delete(status);
      } else {
        next.add(status);
      }

      return next;
    });
  }

  function resetFilters() {
    setSource("all");
    setSearch("");
    setVisibleStatuses(new Set(statuses));
  }

  const columns = [
    { key: "lead", header: "Lead" },
    { key: "customer", header: "Customer" },
    { key: "trip-interest", header: "Trip interest" },
    { key: "source", header: "Source" },
    { key: "status", header: "Status" },
    { key: "quotation", header: "Quotation" },
    { key: "action", header: "Action" },
  ];

  const rows = filteredLeads.map((lead) => {
    const sourceCampaign =
      lead.campaign && typeof lead.campaign === "object"
        ? lead.campaign
        : null;

    const quotation =
      lead.quotation && typeof lead.quotation === "object"
        ? lead.quotation
        : null;

    return {
      id: String(lead._id),
      cells: [
        <div key="lead" className="p-4">
          <p className="font-mono text-xs">
            {lead.leadNumber}
          </p>
          <p className="text-xs text-muted-foreground">
            {formatDate(lead.createdAt)}
          </p>
        </div>,

        <div key="customer" className="p-4">
          <p className="font-medium">
            {lead.customerName}
          </p>
          <p className="text-xs text-muted-foreground">
            {lead.phone}
            {lead.email ? ` · ${lead.email}` : ""}
          </p>
        </div>,

        <div key="trip-interest" className="p-4">
          <p>{lead.destination || "Not specified"}</p>
          <p className="text-xs text-muted-foreground">
            {lead.travelers} traveler(s)
            {lead.budget != null
              ? ` · ${formatINR(lead.budget)}`
              : ""}
          </p>
        </div>,

        <div key="source" className="p-4">
          <p>{lead.source}</p>
          {sourceCampaign && (
            <Link
              className="text-xs text-primary hover:underline"
              href="/campaigns"
            >
              {sourceCampaign.name}
            </Link>
          )}
        </div>,

        <div key="status" className="p-4">
          <StatusBadge status={lead.status} />
        </div>,

        <div key="quotation" className="p-4">
          {quotation ? (
            <Link
              href="/lms/quotations"
              className="font-mono text-xs text-primary hover:underline"
            >
              {quotation.quotationNumber}
            </Link>
          ) : (
            <QuotationDrawer
              leads={leads}
              leadId={lead._id}
            />
          )}
        </div>,

        <div key="action" data-row-actions="" className="p-4 text-right">
          <LeadRowActions lead={lead} campaigns={campaigns} />
        </div>,
      ],
    };
  });

  if (loading) {
    return (
      <div className="flex min-h-64 items-center justify-center gap-2">
        <Loader2 className="size-5 animate-spin text-primary" />
        <span className="text-sm text-muted-foreground">
          Loading leads...
        </span>
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        icon={UserRoundSearch}
        title="Unable to load leads"
        description={error}
        action={
          <Button
            onClick={() => setRetry((current) => current + 1)}
          >
            Try again
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">Leads</h2>

          <p className="text-sm text-muted-foreground">
            {campaign
              ? `${leads.length} leads from ${campaign.name}`
              : `${leads.length} total customer enquiries`}

            {campaignId && (
              <>
                {" · "}
                <Link
                  href="/lms/leads"
                  className="text-primary hover:underline"
                >
                  Clear campaign filter
                </Link>
              </>
            )}
          </p>
        </div>

        <LeadDrawer
          campaigns={campaigns}
          defaultCampaignId={campaignId}
        />
      </div>

      {/* Filters */}
      <Card className="overflow-hidden">
        <CardContent className="space-y-4 p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Filter className="size-4 text-primary" />
              Filters
            </div>

            {/* Search */}
            <div className="relative w-full lg:max-w-sm">
              <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />

              <Input
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
                placeholder="Search lead, customer, contact or destination..."
                className="pl-9"
                aria-label="Search leads"
              />
            </div>

            {/* Source Filter */}
            <div className="w-full lg:w-72">
              <Select
                value={source}
                onChange={(event) =>
                  setSource(event.target.value)
                }
                aria-label="Filter leads by source"
              >
                <option value="all">All sources</option>

                {sourceOptions.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </Select>
            </div>

            <p className="text-sm text-muted-foreground lg:ml-auto">
              Showing {filteredLeads.length} of{" "}
              {leads.length} leads
            </p>

            {changed && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={resetFilters}
              >
                <RotateCcw className="size-4" />
                Reset
              </Button>
            )}
          </div>

          {/* Status Filter */}
          <div
            className="flex flex-wrap gap-2"
            aria-label="Filter leads by status"
          >
            {statuses.map((status) => (
              <label
                key={status}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-2 text-sm font-medium capitalize transition-opacity",
                  statusStyles[status],
                  !visibleStatuses.has(status) &&
                    "opacity-40 grayscale"
                )}
              >
                <input
                  type="checkbox"
                  checked={visibleStatuses.has(status)}
                  onChange={() => toggleStatus(status)}
                  className="size-4 cursor-pointer accent-current"
                />

                {status}
              </label>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Leads Table */}
      {filteredLeads.length > 0 ? (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            <DataTable
              columns={columns}
              rows={rows}
            />
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          icon={UserRoundSearch}
          title={
            changed ? "No matching leads" : "No leads yet"
          }
          description={
            changed
              ? "Try another search, source or lead status."
              : "Add a lead manually or attribute one to a marketing campaign."
          }
          action={
            changed ? (
              <Button
                type="button"
                variant="outline"
                onClick={resetFilters}
              >
                Reset filters
              </Button>
            ) : (
              <LeadDrawer
                campaigns={campaigns}
                defaultCampaignId={campaignId}
              />
            )
          }
        />
      )}
    </div>
  );
}

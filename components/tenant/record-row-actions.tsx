"use client";

import { ExternalLink, Mail, MessageCircle, Pencil } from "lucide-react";
import { HotelReservationDrawer } from "@/components/hotel-reservation-drawer";
import { LeadDrawer } from "@/components/lead-drawer";
import { QuotationDrawer } from "@/components/quotation-drawer";
import { ReputationDrawer } from "@/components/reputation-drawer";
import { TableRowActions, type TableRowAction } from "@/components/table-row-actions";
import { TravelTrackingDrawer } from "@/components/travel-tracking-drawer";
import { VisaDrawer } from "@/components/visa-drawer";
import { formatINR } from "@/lib/utils";
import type { CampaignDTO, HotelReservationDTO, InventoryAssetDTO, LeadDTO, QuotationDTO, ReputationDTO, TicketTrackingDTO, UserDTO, VisaApplicationDTO } from "@/types";

/** wa.me needs digits only; returns null when there is nothing usable. */
function waNumber(phone?: string | null) {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits.length >= 8 ? digits : null;
}

function whatsapp(phone: string | null | undefined, text: string): TableRowAction {
  const number = waNumber(phone);
  return {
    key: "whatsapp", label: "WhatsApp", icon: MessageCircle, disabled: !number,
    onClick: () => { window.open(`https://wa.me/${number}?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer"); },
  };
}

const edit = (render: TableRowAction["render"]): TableRowAction => ({ key: "edit", label: "Edit", icon: Pencil, render });

export function LeadRowActions({ lead, campaigns }: { lead: LeadDTO; campaigns: CampaignDTO[] }) {
  return <TableRowActions label={`Actions for ${lead.leadNumber}`} actions={[
    edit((trigger) => <LeadDrawer lead={lead} campaigns={campaigns} trigger={trigger} />),
    whatsapp(lead.phone, `Hello ${lead.customerName}, thank you for your enquiry (${lead.leadNumber}).`),
  ]} />;
}

export function TicketRowActions({ record, leads, customers }: { record: TicketTrackingDTO; leads: LeadDTO[]; customers: UserDTO[] }) {
  return <TableRowActions label={`Actions for ${record.trackingNumber}`} actions={[
    edit((trigger) => <TravelTrackingDrawer kind="ticket" record={record} leads={leads} customers={customers} trigger={trigger} />),
    whatsapp(record.phone, `Hello ${record.customerName}, your ${record.ticketType} ticket ${record.origin} → ${record.destination} (${record.trackingNumber}) status: ${record.status.replaceAll("_", " ")}.`),
  ]} />;
}

export function HotelReservationRowActions({ record, hotels, leads, customers }: { record: HotelReservationDTO; hotels: InventoryAssetDTO[]; leads: LeadDTO[]; customers: UserDTO[] }) {
  return <TableRowActions label={`Actions for ${record.trackingNumber}`} actions={[
    edit((trigger) => <HotelReservationDrawer record={record} hotels={hotels} leads={leads} customers={customers} trigger={trigger} />),
    whatsapp(record.phone, `Hello ${record.customerName}, your stay at ${record.hotelName} (${record.trackingNumber}) status: ${record.status.replaceAll("_", " ")}.`),
  ]} />;
}

export function VisaRowActions({ visa, leads, customers }: { visa: VisaApplicationDTO; leads: LeadDTO[]; customers: UserDTO[] }) {
  return <TableRowActions label={`Actions for ${visa.visaNumber}`} actions={[
    edit((trigger) => <VisaDrawer visa={visa} leads={leads} customers={customers} trigger={trigger} />),
    whatsapp(visa.phone, `Hello, your visa application ${visa.visaNumber} status: ${String(visa.status).replaceAll("_", " ")}.`),
  ]} />;
}

export function ReputationRowActions({ record }: { record: ReputationDTO }) {
  return <TableRowActions label={`Actions for review by ${record.reviewerName}`} actions={[
    edit((trigger) => <ReputationDrawer record={record} trigger={trigger} />),
    { key: "open", label: "Open review", icon: ExternalLink, hidden: !record.reviewUrl, onClick: () => { window.open(record.reviewUrl, "_blank", "noopener,noreferrer"); } },
  ]} />;
}

export function QuotationRowActions({ quotation, leads, customers, siteUrl }: { quotation: QuotationDTO; leads: LeadDTO[]; customers: UserDTO[]; siteUrl: string }) {
  const message = `Hello ${quotation.customerName},\n\nYour quotation ${quotation.quotationNumber} for ${quotation.title} is ready.\n\nTotal: ${formatINR(quotation.totalAmount)}\nValid until: ${new Date(quotation.validUntil).toLocaleDateString("en-IN")}\n\nView quotation: ${new URL(`/quotation/${quotation.shareToken}`, siteUrl || "http://localhost:3000")}`;
  return <TableRowActions label={`Actions for ${quotation.quotationNumber}`} actions={[
    edit((trigger) => <QuotationDrawer quotation={quotation} leads={leads} customers={customers} trigger={trigger} />),
    { ...whatsapp(quotation.customerPhone, message), label: "Send WhatsApp" },
    {
      key: "email", label: "Send Email", icon: Mail, disabled: !quotation.customerEmail,
      onClick: () => { window.location.href = `mailto:${quotation.customerEmail}?subject=${encodeURIComponent(`Quotation ${quotation.quotationNumber} - ${quotation.title}`)}&body=${encodeURIComponent(message)}`; },
    },
  ]} />;
}

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
HotelReservationRowActions.displayName = "HotelReservationRowActions";

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
LeadRowActions.displayName = "LeadRowActions";

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
QuotationRowActions.displayName = "QuotationRowActions";

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
ReputationRowActions.displayName = "ReputationRowActions";

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
TicketRowActions.displayName = "TicketRowActions";

// Keeps the name in production builds, where DataTable uses it to avoid wrapping this menu in a second one.
VisaRowActions.displayName = "VisaRowActions";

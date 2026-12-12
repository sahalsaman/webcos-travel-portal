import type { BookingConfirmation } from "@/lib/booking-confirmation";
import path from "node:path";
import { buildMultiPagePdf, loadIndexedPngIfPresent, pdfLine as line } from "@/lib/simple-pdf";

const GREEN = "0.04 0.27 0.23";
const TEAL = "0.03 0.50 0.40";
const GOLD = "0.77 0.49 0.10";
const INK = "0.10 0.13 0.16";
const MUTED = "0.40 0.44 0.47";
const BORDER = "0.82 0.86 0.85";
const CREAM = "0.97 0.96 0.92";
const MINT = "0.84 0.92 0.89";
const voibeeWatermark = loadIndexedPngIfPresent(path.join(process.cwd(), "public", "voibee-pdf-watermark.png"), "VoibeeLogo");

export type BookingPdfStyle = { theme?: string; color?: string };

function pdfColor(hex: string | undefined, fallback: string) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return fallback;
  const value = hex.slice(1);
  return [0, 2, 4].map((offset) => (Number.parseInt(value.slice(offset, offset + 2), 16) / 255).toFixed(3)).join(" ");
}

function money(value: number) {
  return `INR ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(value)}`;
}

function date(value: string) {
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
}

function wrapText(value: string, limit = 72) {
  const words = value.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).flatMap((word) => word.length > limit ? word.match(new RegExp(`.{1,${limit}}`, "g")) ?? [word] : [word]);
  const lines: string[] = [];
  let current = "";
  words.forEach((word) => {
    if (`${current} ${word}`.trim().length > limit && current) {
      lines.push(current);
      current = word;
    } else current = `${current} ${word}`.trim();
  });
  if (current) lines.push(current);
  return lines;
}

function fitText(value: string, limit: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length > limit ? `${normalized.slice(0, Math.max(1, limit - 1)).trimEnd()}…` : normalized;
}

function fillRect(x: number, y: number, width: number, height: number, color: string) {
  return `${color} rg ${x} ${y} ${width} ${height} re f`;
}

function strokeRect(x: number, y: number, width: number, height: number, color = BORDER) {
  return `${color} RG 0.7 w ${x} ${y} ${width} ${height} re S`;
}

function rule(x1: number, y1: number, x2: number, y2: number, color = BORDER, width = 0.7) {
  return `${color} RG ${width} w ${x1} ${y1} m ${x2} ${y2} l S`;
}

function titleCase(value: string) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : value;
}

function assetDetails(asset: unknown, fallback: string) {
  if (!asset || typeof asset === "string") return { title: fallback, description: "" };
  const value = asset as { name?: string; description?: string };
  return { title: value.name || fallback, description: value.description || "" };
}

/** An inventory vehicle, or a temporary transport's own title/description. */
function transportDetails(item: { vehicle_id?: unknown; title?: string; description?: string }) {
  const vehicle = assetDetails(item.vehicle_id, item.title || "Selected transport");
  return { title: vehicle.title, description: vehicle.description || item.description || "" };
}

function itineraryHeight(day: BookingConfirmation["trip"]["itinerary"][number]) {
  let height = 52;
  if (day.description) height += wrapText(day.description, 78).length * 10 + 4;
  (day.transports ?? []).forEach((item) => { height += 11 + wrapText(transportDetails(item).description, 56).length * 9 + 5; });
  (day.hotels ?? []).forEach((hotel) => { height += 11 + wrapText(assetDetails(hotel.hotel_id, "Selected hotel").description, 56).length * 9 + 5; });
  if (day.meals?.length) height += 22;
  (day.sightseeing ?? []).forEach((place) => { height += 11 + wrapText(place.description || "", 55).length * 9 + 4; });
  return Math.max(104, height + 14);
}

function renderItineraryDay(
  commands: string[],
  day: BookingConfirmation["trip"]["itinerary"][number],
  index: number,
  top: number,
  height: number,
  palette: { primary: string; accent: string },
) {
  const bottom = top - height;
  commands.push(strokeRect(42, bottom, 511, height));
  commands.push(rule(42, top, 553, top, palette.primary, 3));
  commands.push(line(`DAY ${day.day || index + 1}`, 62, top - 21, 8, false, palette.accent));
  commands.push(line(fitText(day.title || `Day ${index + 1}`, 60), 62, top - 39, 15, false, palette.primary));
  let y = top - 52;
  if (day.description) {
    wrapText(day.description, 78).forEach((text) => {
      commands.push(line(text, 62, y, 8, false, MUTED));
      y -= 10;
    });
    y -= 4;
  }

  const addRows = (label: string, rows: Array<{ title: string; description?: string }>) => {
    if (!rows.length) return;
    commands.push(line(label, 62, y, 7, false, MUTED));
    rows.forEach((row, rowIndex) => {
      commands.push(line(`${rowIndex ? "+ " : ""}${row.title}`, 146, y, 8, false, INK));
      y -= 11;
      wrapText(row.description || "", 56).forEach((text) => {
        commands.push(line(text, 146, y, 7, false, MUTED));
        y -= 9;
      });
      if (rowIndex < rows.length - 1) y -= 2;
    });
    y -= 5;
  };

  addRows("TRANSPORT", (day.transports ?? []).map(transportDetails));
  addRows("STAY", (day.hotels ?? []).map((hotel) => assetDetails(hotel.hotel_id, "Selected hotel")));
  if (day.meals?.length) {
    commands.push(line("MEALS", 62, y, 7, false, MUTED));
    commands.push(line(day.meals.map(titleCase).join(", "), 146, y, 8, false, INK));
    y -= 22;
  }
  if (day.sightseeing?.length) {
    commands.push(line("SIGHTSEEING", 62, y, 7, false, palette.primary));
    commands.push(rule(132, y + 5, 132, Math.max(bottom + 16, y - (day.sightseeing.length * 32)), palette.accent, 1.4));
    day.sightseeing.forEach((place) => {
      commands.push(line(place.name, 148, y, 9, false, INK));
      y -= 11;
      wrapText(place.description || "", 55).forEach((text) => {
        commands.push(line(text, 148, y, 7, false, MUTED));
        y -= 9;
      });
      y -= 4;
    });
  }
  return bottom;
}

function firstPage(booking: BookingConfirmation, brand: { name: string; siteUrl: string }, style: BookingPdfStyle) {
  const primary = pdfColor(style.color, GREEN);
  const accent = style.theme === "sunset" ? GOLD : primary;
  const guests = booking.travelerDetails.travellers || booking.seats;
  const durationDays = Math.max(1, Math.round((new Date(booking.travelEndDate).getTime() - new Date(booking.travelStartDate).getTime()) / 86_400_000) + 1);
  const commands: string[] = [
    line(fitText(brand.siteUrl, 62), 204, 810, 9, false, MUTED),
    fillRect(42, 685, 511, 115, primary),
    line(brand.name.toUpperCase(), 62, 772, 9, false, accent),
    line(booking.bookingNumber, 430, 772, 9, false, "1 1 1"),
    line(fitText(booking.trip.title, 36), 62, 726, 27, false, "1 1 1"),
    line("Curated travel document", 62, 706, 9, false, "0.88 0.93 0.92"),
    fillRect(42, 605, 511, 80, CREAM),
    strokeRect(42, 605, 511, 80),
    rule(186, 605, 186, 685), rule(340, 605, 340, 685), rule(468, 605, 468, 685),
    line("DESTINATION", 55, 665, 7, false, MUTED),
    line(fitText(`${booking.trip.destination}, ${booking.trip.country}`, 35), 55, 642, 11, false, INK),
    line("TRAVEL DATES", 199, 665, 7, false, MUTED),
    line(`${date(booking.travelStartDate)} -`, 199, 642, 10, false, INK),
    line(date(booking.travelEndDate), 199, 627, 10, false, INK),
    line(`${durationDays} DAYS / ${Math.max(0, durationDays - 1)} NIGHT${durationDays === 2 ? "" : "S"}`, 199, 611, 7, false, primary),
    line("DEPARTURE", 353, 665, 7, false, MUTED),
    line(fitText(booking.travelerDetails.departureCity || booking.trip.pickupLocation || "Joining Direct", 19), 353, 642, 10, false, INK),
    line("GUESTS", 481, 665, 7, false, MUTED),
    line(String(guests), 481, 642, 11, false, INK),
    line(`traveler${guests === 1 ? "" : "s"}`, 481, 625, 10, false, INK),
    strokeRect(42, 478, 511, 127),
    rule(291, 478, 291, 605),
    fillRect(291, 478, 262, 127, MINT),
    line("LEAD TRAVELER", 64, 575, 9, false, primary),
    line(fitText(booking.travelerDetails.name, 28), 64, 546, 16, false, INK),
    line(fitText(booking.travelerDetails.email, 47), 64, 524, 8, false, INK),
    line(fitText(booking.travelerDetails.phone, 36), 64, 508, 8, false, INK),
    line("PAYMENT SUMMARY", 314, 575, 9, false, primary),
    line(money(booking.totalAmount), 314, 540, 23, false, primary),
    line(priceSummary(booking, money), 314, 523, 8, false, MUTED),
    line(`STATUS - ${booking.paymentStatus.toUpperCase()}`, 314, 500, 8, false, primary),
  ];
  return { commands, y: 458 };
}

function continuationPage(booking: BookingConfirmation, brand: { name: string; siteUrl: string }, style: BookingPdfStyle) {
  const primary = pdfColor(style.color, GREEN);
  const accent = style.theme === "sunset" ? GOLD : primary;
  return {
    commands: [
      fillRect(0, 774, 595, 68, primary),
      line(brand.name.toUpperCase(), 42, 810, 9, false, accent),
      line(booking.bookingNumber, 444, 810, 8, false, "1 1 1"),
      line(`ITINERARY - ${fitText(booking.trip.title, 48)}`, 42, 788, 15, false, "1 1 1"),
    ],
    y: 754,
  };
}

export function createBookingConfirmationPdf(booking: BookingConfirmation, brand: { name: string; siteUrl: string }, style: BookingPdfStyle = {}) {
  const palette = { primary: pdfColor(style.color, GREEN), accent: style.theme === "sunset" ? GOLD : pdfColor(style.color, TEAL) };
  const first = firstPage(booking, brand, style);
  const pages: string[][] = [first.commands];
  let commands = first.commands;
  let y = first.y;

  booking.trip.itinerary?.forEach((day, index) => {
    const height = Math.min(650, itineraryHeight(day));
    if (y - height < 62) {
      const next = continuationPage(booking, brand, style);
      commands = next.commands;
      pages.push(commands);
      y = next.y;
    }
    y = renderItineraryDay(commands, day, index, y, height, palette) - 12;
  });

  const pageCount = pages.length;
  pages.forEach((page, index) => {
    page.push(rule(42, 42, 553, 42, BORDER));
    page.push(line(`${brand.name.toUpperCase()} - Computer-generated booking document`, 42, 24, 7, false, MUTED));
    page.push(line(`${index + 1} / ${pageCount}`, 520, 24, 7, false, MUTED));
  });
  const watermark = voibeeWatermark && /voibee/i.test(brand.name)
    ? { image: voibeeWatermark, width: 350, height: Math.round(350 * voibeeWatermark.height / voibeeWatermark.width), opacity: 0.055 }
    : undefined;
  return buildMultiPagePdf(pages, watermark);
}

/** "₹X per traveler x N", or the traveller types when children / infants are priced differently. */
function priceSummary(booking: { sellingPrice: number; seats: number; priceLines?: Array<{ type: string; label: string; count: number; free: number }> }, money: (value: number) => string) {
  const lines = booking.priceLines ?? [];
  if (!lines.some((entry) => entry.type !== "adult")) return `${money(booking.sellingPrice)} per traveler x ${booking.seats}`;
  return lines.map((entry) => `${entry.count} ${entry.label.toLowerCase()}${entry.free ? ` (${entry.free} free)` : ""}`).join(", ").slice(0, 60);
}

import type { ItineraryItem, TripDTO } from "@/types";
import { buildMultiPagePdf, decodePng, pdfLine as line, pdfPlaceImage, readJpeg, type PdfJpegImage, type PdfRgbImage } from "@/lib/simple-pdf";

/**
 * The downloadable package brochure: cover, photos, overview, day-wise itinerary
 * (hotels, transport, meals, sightseeing, activities), inclusions, add-ons and
 * notes, with the agency logo faintly in the background of every page.
 */

const PAGE_TOP = 800;
const PAGE_BOTTOM = 70;
const LEFT = 42;
const WIDTH = 511;
const INK = "0.10 0.13 0.16";
const MUTED = "0.40 0.44 0.47";
const BORDER = "0.84 0.87 0.90";
const SOFT = "0.96 0.97 0.98";
const MAX_IMAGES = 60;

type Brand = { name: string; siteUrl: string; logoUrl?: string; primaryColor?: string; phone?: string; whatsapp?: string; email?: string; address?: string };
type Destination = { title?: string; description?: string; images?: string[] } | null;
type PdfImage = PdfRgbImage | PdfJpegImage;

function pdfColor(hex: string | undefined, fallback: string) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return fallback;
  return [1, 3, 5].map((offset) => (Number.parseInt(hex.slice(offset, offset + 2), 16) / 255).toFixed(3)).join(" ");
}
const money = (value: number) => `INR ${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(Number(value) || 0)}`;
const fill = (x: number, y: number, w: number, h: number, color: string) => `${color} rg ${x} ${y} ${w} ${h} re f`;
const stroke = (x: number, y: number, w: number, h: number, color = BORDER) => `${color} RG 0.7 w ${x} ${y} ${w} ${h} re S`;
const rule = (y: number, color = BORDER) => `${color} RG 0.7 w ${LEFT} ${y} m ${LEFT + WIDTH} ${y} l S`;

/** Splits text into lines that fit `width` points at font `size` (Helvetica, average glyph ≈ 0.45em). */
function wrap(value: string, width: number, size: number) {
  const limit = Math.max(8, Math.floor(width / (size * 0.45)));
  const lines: string[] = [];
  for (const paragraph of String(value || "").split(/\n+/)) {
    const words = paragraph.replace(/\s+/g, " ").trim().split(" ").filter(Boolean).flatMap((word) => word.length > limit ? word.match(new RegExp(`.{1,${limit}}`, "g")) ?? [word] : [word]);
    let current = "";
    for (const word of words) {
      if (`${current} ${word}`.trim().length > limit && current) { lines.push(current); current = word; } else current = `${current} ${word}`.trim();
    }
    if (current) lines.push(current);
  }
  return lines;
}
const fit = (value: string, width: number, size: number) => { const limit = Math.floor(width / (size * 0.5)); const text = String(value || "").replace(/\s+/g, " ").trim(); return text.length > limit ? `${text.slice(0, limit - 1)}...` : text; };

const asset = (value: unknown) => value && typeof value === "object" && "name" in value ? value as { name?: string; image?: string; images?: string[]; city?: string; state?: string; vehicleType?: string; passengerCapacity?: number; description?: string; rooms?: Array<{ _id?: string; name?: string; category?: string }> } : null;
const activityOf = (value: unknown) => value && typeof value === "object" && "title" in value ? value as { title?: string; duration?: string; shortDescription?: string; images?: string[] } : null;

/** A day the agency left empty (no details, title missing or just "Day n") is left out. */
function dayHasContent(day: ItineraryItem) {
  const title = (day.title || "").trim();
  return Boolean((title && !/^day\s*\d+$/i.test(title)) || day.description?.trim() || day.specials?.length || day.highlights?.length || day.hotels?.length || day.transports?.length || day.meals?.length || day.sightseeing?.length || day.activity?.length);
}

/** Image URL resized and converted for the PDF (JPEG for photos, PNG for the logo so it keeps transparency). */
function sizedUrl(url: string, width: number, format: "jpg" | "png", origin: string) {
  try {
    const parsed = new URL(url, origin);
    if (parsed.hostname === "res.cloudinary.com" && parsed.pathname.includes("/upload/")) {
      parsed.pathname = parsed.pathname.replace("/upload/", `/upload/w_${width},c_limit,f_${format},q_70/`);
    } else if (parsed.hostname.endsWith("unsplash.com")) {
      parsed.searchParams.set("w", String(width)); parsed.searchParams.set("fm", format); parsed.searchParams.set("q", "70");
    } else if (parsed.hostname === "images.pexels.com") {
      parsed.searchParams.set("w", String(width)); parsed.searchParams.set("auto", "compress");
    }
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : "";
  } catch {
    return "";
  }
}

async function loadImage(url: string, name: string, width: number, origin: string, format: "jpg" | "png" = "jpg"): Promise<PdfImage | null> {
  const target = url ? sizedUrl(url, width, format, origin) : "";
  if (!target) return null;
  try {
    const response = await fetch(target, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 4_000_000) return null;
    return readJpeg(bytes, name) ?? decodePng(bytes, name);
  } catch {
    return null;
  }
}

/** Draws `image` inside a box, cropped to fill it (clip + scale), so photos never stretch. */
function cover(image: PdfImage, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / image.width, h / image.height);
  const iw = image.width * scale, ih = image.height * scale;
  return `q ${x} ${y} ${w} ${h} re W n ${pdfPlaceImage(image.name, x - (iw - w) / 2, y - (ih - h) / 2, iw, ih)} Q`;
}
function contain(image: PdfImage, x: number, y: number, w: number, h: number) {
  const scale = Math.min(w / image.width, h / image.height);
  const iw = image.width * scale, ih = image.height * scale;
  return pdfPlaceImage(image.name, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

/** Phone, WhatsApp, email and address lines of the agency (empty ones left out). */
function contactLines(brand: Brand) {
  return [brand.phone ? `Phone: ${brand.phone}` : "", brand.whatsapp && brand.whatsapp !== brand.phone ? `WhatsApp: ${brand.whatsapp}` : "", brand.email ? `Email: ${brand.email}` : "", brand.siteUrl ? `Website: ${brand.siteUrl}` : "", brand.address ? `Address: ${brand.address}` : ""].filter(Boolean);
}

export async function createPackageDetailPdf(trip: TripDTO, brand: Brand, origin = "", destination: Destination = null) {
  const primary = pdfColor(brand.primaryColor, "0.05 0.28 0.52");
  const days = trip.itinerary ?? [];
  const shownDays = days.map((day, index) => ({ day, index })).filter(({ day }) => dayHasContent(day));
  const dayCount = Math.max(1, trip.durationDays || days.length || 1);
  const nights = trip.durationNights ?? Math.max(0, dayCount - 1);

  // ---- images (fetched in parallel, capped) ----
  const wanted: Array<{ key: string; url: string; width: number; format?: "jpg" | "png" }> = [];
  const want = (key: string, url: string | undefined, width: number, format?: "jpg" | "png") => { if (url && wanted.length < MAX_IMAGES && !wanted.some((item) => item.key === key)) wanted.push({ key, url, width, format }); };
  want("logo", brand.logoUrl, 500, "png");
  (trip.images ?? []).slice(0, 5).forEach((url, index) => want(`gallery${index}`, url, index ? 400 : 1000));
  (destination?.images ?? []).slice(0, 1).forEach((url, index) => want(`dest${index}`, url, 500));
  for (const { day, index } of shownDays) {
    (day.highlights ?? []).slice(0, 6).forEach((item, n) => want(`d${index}h${n}`, item.image, 400));
    (day.hotels ?? []).slice(0, 4).forEach((option, n) => { const hotel = asset(option.hotel_id); want(`d${index}ho${n}`, option.image || hotel?.image || hotel?.images?.[0], 240); });
    (day.transports ?? []).slice(0, 3).forEach((item, n) => want(`d${index}t${n}`, asset(item.vehicle_id)?.image, 240));
    (day.sightseeing ?? []).slice(0, 8).forEach((place, n) => want(`d${index}s${n}`, place.image, 240));
    (day.activity ?? []).slice(0, 6).forEach((item, n) => want(`d${index}a${n}`, item.image || activityOf(item.activity_id)?.images?.[0], 240));
  }
  (trip.addons ?? []).slice(0, 8).forEach((addon, n) => want(`addon${n}`, addon.image, 240));
  (trip.addonActivities ?? []).slice(0, 6).forEach((item, n) => want(`addact${n}`, activityOf(item.activity_id)?.images?.[0], 240));
  const loaded = await Promise.all(wanted.map((item, n) => loadImage(item.url, `Im${n}`, item.width, origin, item.format)));
  const images = new Map<string, PdfImage>();
  wanted.forEach((item, n) => { const image = loaded[n]; if (image) images.set(item.key, image); });
  const logo = images.get("logo");

  // ---- page flow ----
  const pages: string[][] = [];
  let page: string[] = [];
  let y = PAGE_TOP;
  const newPage = () => {
    page = [];
    if (logo) page.push(`q /BG gs ${contain(logo, 147, 321, 300, 200)} Q`);
    pages.push(page);
    y = PAGE_TOP;
  };
  const ensure = (height: number) => { if (y - height < PAGE_BOTTOM) newPage(); };
  const heading = (text: string) => { ensure(90); y -= 8; page.push(line(text.toUpperCase(), LEFT, y, 12, true, primary)); y -= 8; page.push(`${primary} RG 1.5 w ${LEFT} ${y} m ${LEFT + 60} ${y} l S`); y -= 16; };
  const paragraph = (text: string, size = 9.5, color = INK, x = LEFT, width = WIDTH) => { for (const textLine of wrap(text, width, size)) { ensure(size + 4); page.push(line(textLine, x, y, size, false, color)); y -= size + 4; } };
  const bullet = (text: string, x = LEFT) => { const lines = wrap(text, WIDTH - (x - LEFT) - 12, 9.5); lines.forEach((textLine, index) => { ensure(14); page.push(line(index ? textLine : `-  ${textLine}`, x + (index ? 10 : 0), y, 9.5)); y -= 13.5; }); };

  /** Rows with an optional photo on the left (hotels, transport, places, activities, add-ons). */
  const cardRows = (rows: Array<{ name: string; text: string; image?: PdfImage; meta?: string }>) => {
    for (const row of rows) {
      const textX = row.image ? LEFT + 70 : LEFT;
      const lines = wrap(row.text, WIDTH - (textX - LEFT), 8.5).slice(0, 4);
      const height = Math.max(row.image ? 52 : 0, 14 + (row.meta ? 11 : 0) + lines.length * 11);
      ensure(height + 6);
      if (row.image) page.push(cover(row.image, LEFT, y - 50, 62, 50));
      page.push(line(fit(row.name, WIDTH - (textX - LEFT), 9.5), textX, y - 10, 9.5, true, INK));
      let ty = y - 10;
      if (row.meta) { ty -= 11; page.push(line(fit(row.meta, WIDTH - (textX - LEFT), 8), textX, ty, 8, false, primary)); }
      lines.forEach((textLine) => { ty -= 11; page.push(line(textLine, textX, ty, 8.5, false, MUTED)); });
      y -= height + 6;
    }
  };
  const addonCards = cardRows;

  newPage();

  // Cover band: logo, agency, title, key facts.
  page.push(fill(0, 700, 595, 142, primary));
  if (logo) page.push(`q 1 1 1 rg 42 744 74 74 re f Q`, contain(logo, 46, 748, 66, 66));
  const textX = logo ? 130 : LEFT;
  page.push(line(fit(brand.name.toUpperCase(), 380, 11), textX, 800, 11, true, "1 1 1"));
  page.push(line("TOUR PACKAGE", textX, 784, 8, false, "0.85 0.9 1"));
  wrap(trip.title, 595 - textX - 42, 20).slice(0, 2).forEach((textLine, index) => page.push(line(textLine, textX, 756 - index * 24, 20, true, "1 1 1")));
  page.push(line(fit(`${[trip.destination, trip.country].filter(Boolean).join(", ")}  |  ${dayCount} Day${dayCount === 1 ? "" : "s"} / ${nights} Night${nights === 1 ? "" : "s"}  |  ${trip.category}`, 595 - textX - 42, 9), textX, 712, 9, false, "0.9 0.94 1"));
  y = 688;

  // Photos: large cover + up to 4 thumbnails.
  const main = images.get("gallery0");
  if (main) {
    page.push(cover(main, LEFT, y - 250, WIDTH, 250));
    y -= 258;
    const thumbs = [1, 2, 3, 4].map((n) => images.get(`gallery${n}`)).filter((image): image is PdfImage => Boolean(image));
    if (thumbs.length) {
      const gap = 6, w = (WIDTH - gap * (thumbs.length - 1)) / thumbs.length;
      thumbs.forEach((image, n) => page.push(cover(image, LEFT + n * (w + gap), y - 82, w, 82)));
      y -= 90;
    }
  }

  // Price box.
  y -= 6;
  page.push(fill(LEFT, y - 44, WIDTH, 44, SOFT), stroke(LEFT, y - 44, WIDTH, 44));
  page.push(line("STARTING FROM", LEFT + 14, y - 17, 7.5, true, MUTED));
  page.push(line(`${money(trip.basePrice)} per person`, LEFT + 14, y - 34, 14, true, primary));
  page.push(line(fit(trip.holidayPackage === false && trip.startDate ? `Departure: ${new Date(trip.startDate).toDateString()}` : "Choose your travel date", 200, 8.5), 340, y - 17, 8.5, false, MUTED));
  page.push(line(fit(trip.pickupLocation ? `Pickup: ${trip.pickupLocation}` : "Twin sharing, subject to availability", 200, 8.5), 340, y - 32, 8.5, false, MUTED));
  y -= 60;

  const contacts = contactLines(brand);
  if (contacts.length) {
    const rows = contacts.flatMap((text) => wrap(text, WIDTH - 32, 8.5)).slice(0, 6);
    const boxHeight = 24 + rows.length * 12;
    ensure(boxHeight + 8);
    page.push(stroke(LEFT, y - boxHeight, WIDTH, boxHeight, primary));
    page.push(line(`CONTACT ${brand.name.toUpperCase()}`, LEFT + 14, y - 15, 7.5, true, primary));
    rows.forEach((text, n) => page.push(line(text, LEFT + 14, y - 29 - n * 12, 8.5, false, INK)));
    y -= boxHeight + 10;
  }

  heading("Overview");
  paragraph(trip.description || `Contact ${brand.name} for complete package information.`);
  if (trip.tags?.length) { y -= 2; paragraph(`Tags: ${trip.tags.join(", ")}`, 8.5, MUTED); }

  // About the destination (its record in Inventory → Destinations).
  if (destination && (destination.description || images.has("dest0"))) {
    heading(`About ${destination.title || trip.destination}`);
    const photo = images.get("dest0");
    const textX = photo ? LEFT + 172 : LEFT;
    const lines = wrap(destination.description || "", WIDTH - (textX - LEFT), 9).slice(0, 12);
    const height = Math.max(photo ? 112 : 0, lines.length * 13);
    ensure(height + 6);
    if (photo) page.push(cover(photo, LEFT, y - 110, 160, 110));
    lines.forEach((text, n) => page.push(line(text, textX, y - 9 - n * 13, 9, false, INK)));
    y -= height + 10;
  }

  // Day-wise itinerary.
  if (shownDays.length) {
    heading("Day-wise itinerary");
    for (const { day, index } of shownDays) {
      // Keep the day header with its first block (photos, or the first lines of text).
      const hasPhotos = [0, 1, 2].some((n) => images.has(`d${index}h${n}`));
      ensure(34 + (hasPhotos ? 102 : 40));
      page.push(fill(LEFT, y - 22, WIDTH, 22, SOFT));
      page.push(fill(LEFT, y - 22, 52, 22, primary), line(`DAY ${index + 1}`, LEFT + 9, y - 15, 9, true, "1 1 1"));
      page.push(line(fit(day.title && !/^day\s*\d+$/i.test(day.title.trim()) ? day.title : `Day ${index + 1}`, WIDTH - 70, 10.5), LEFT + 62, y - 15, 10.5, true, INK));
      y -= 34;
      const highlights = [0, 1, 2, 3, 4, 5].map((n) => images.get(`d${index}h${n}`)).filter((image): image is PdfImage => Boolean(image));
      for (let row = 0; row < highlights.length; row += 3) {
        ensure(100);
        const gap = 6, w = (WIDTH - gap * 2) / 3;
        highlights.slice(row, row + 3).forEach((image, n) => page.push(cover(image, LEFT + n * (w + gap), y - 92, w, 92)));
        y -= 102;
      }
      if (day.description) paragraph(day.description);
      if (day.specials?.length) paragraph(`Highlights: ${day.specials.join(", ")}`, 9, primary);

      const label = (text: string) => { ensure(28); y -= 4; page.push(line(text, LEFT, y, 7.5, true, MUTED)); y -= 13; };
      const cards = (title: string, rows: Array<{ name: string; text: string; image?: PdfImage; meta?: string }>) => { if (!rows.length) return; ensure(80); label(title); cardRows(rows); };
      const roomOf = (option: NonNullable<ItineraryItem["hotels"]>[number]) => option.roomName || asset(option.hotel_id)?.rooms?.find((item) => String(item._id) === String(option.room_id ?? ""))?.name || "";
      cards(day.hotels && day.hotels.length > 1 ? "HOTEL OPTIONS" : "HOTEL STAY", (day.hotels ?? []).map((option, n) => {
        const hotel = asset(option.hotel_id);
        const room = roomOf(option);
        return { name: `${option.name || hotel?.name || "Hotel"}${day.hotels!.length > 1 ? (option.isDefault ? "  (included)" : "  (option)") : ""}`, meta: [room ? `Room: ${room}` : "", [hotel?.city, hotel?.state].filter(Boolean).join(", ")].filter(Boolean).join("  |  ") || undefined, text: option.description || hotel?.description || "", image: images.get(`d${index}ho${n}`) };
      }));
      cards("TRANSPORT", (day.transports ?? []).map((item, n) => { const vehicle = asset(item.vehicle_id); return { name: item.title || vehicle?.name || "Transport", meta: [vehicle?.vehicleType, vehicle?.passengerCapacity ? `${vehicle.passengerCapacity} seats` : ""].filter(Boolean).join("  |  ") || undefined, text: item.description || vehicle?.description || "", image: images.get(`d${index}t${n}`) }; }));
      if (day.meals?.length) { label("MEALS"); bullet(day.meals.map((meal) => meal[0].toUpperCase() + meal.slice(1)).join(", ")); }

      cards("SIGHTSEEING", (day.sightseeing ?? []).map((place, n) => ({ name: place.name, text: place.description, image: images.get(`d${index}s${n}`) })));
      cards("ACTIVITIES", (day.activity ?? []).map((item, n) => { const inventory = activityOf(item.activity_id); return { name: item.name || inventory?.title || "Activity", text: item.description || inventory?.shortDescription || "", meta: inventory?.duration ? `Duration: ${inventory.duration}` : undefined, image: images.get(`d${index}a${n}`) }; }));
      y -= 10;
    }
  }

  if (trip.inclusions?.length) { heading("Inclusions"); trip.inclusions.forEach((item) => bullet(item)); }
  if (trip.exclusions?.length) { heading("Exclusions"); trip.exclusions.forEach((item) => bullet(item)); }

  const addonActivities = (trip.addonActivities ?? []).map((item) => ({ day: item.day, activity: activityOf(item.activity_id) })).filter((item) => item.activity?.title);
  if (trip.addons?.length || addonActivities.length) {
    heading("Optional add-ons");
    addonCards((trip.addons ?? []).map((addon, n) => ({ name: addon.name, meta: `${money(addon.price)}${addon.priceBasis ? ` ${String(addon.priceBasis).replace(/_/g, " ")}` : ""}`, text: addon.description || "", image: images.get(`addon${n}`) })));
    addonCards(addonActivities.map((item) => ({ name: item.activity!.title || "Activity", meta: [item.day ? `Day ${item.day}` : "", item.activity!.duration || ""].filter(Boolean).join("  |  ") || undefined, text: item.activity!.shortDescription || "", image: images.get(`addact${(trip.addonActivities ?? []).findIndex((entry) => activityOf(entry.activity_id) === item.activity)}`) })));
  }

  const notes = [
    trip.visaRequired ? `Visa required${trip.visaFee ? ` (fee ${money(trip.visaFee)} per traveller)` : ""}${trip.visaNote ? `: ${trip.visaNote}` : ""}` : "",
    trip.permitRequired ? `Permit required${trip.permitFee ? ` (fee ${money(trip.permitFee)} per traveller)` : ""}${trip.permitNote ? `: ${trip.permitNote}` : ""}` : "",
    "Prices are per person on twin sharing and depend on the travel date, hotels and rooms chosen.",
    "Package availability and price are subject to confirmation at the time of booking.",
  ].filter(Boolean);
  heading("Good to know");
  notes.forEach((note) => bullet(note));

  const closing = contactLines(brand).flatMap((text) => wrap(text, WIDTH - 32, 9)).slice(0, 6);
  const closingHeight = 56 + closing.length * 13;
  ensure(closingHeight + 14);
  y -= 10;
  page.push(fill(LEFT, y - closingHeight, WIDTH, closingHeight, SOFT), stroke(LEFT, y - closingHeight, WIDTH, closingHeight));
  page.push(line("READY TO TRAVEL?", LEFT + 16, y - 20, 10, true, primary));
  page.push(line(fit(`Book online at ${brand.siteUrl} or contact ${brand.name}.`, WIDTH - 32, 9.5), LEFT + 16, y - 38, 9.5));
  closing.forEach((text, n) => page.push(line(text, LEFT + 16, y - 56 - n * 13, 9, false, INK)));

  const total = pages.length;
  pages.forEach((commands, index) => {
    commands.push(rule(46));
    commands.push(line(fit([brand.name, brand.phone, brand.email, brand.siteUrl].filter(Boolean).join("  |  "), 440, 7.5), LEFT, 32, 7.5, false, MUTED));
    commands.push(line(`Page ${index + 1} of ${total}`, 500, 32, 7.5, false, MUTED));
  });
  return buildMultiPagePdf(pages, undefined, [...images.values()], logo ? { backgroundOpacity: 0.06 } : {});
}

import { buildMultiPagePdf, pdfLine, pdfPlaceImage, type PdfRgbImage } from "@/lib/simple-pdf";

type Json = Record<string, unknown>;
type StoredLeg = Json & { transactionId: number; amount?: number; currency?: string; status?: string; supplierBookingResponse?: Json | null; supplierResponse?: Json | null; itinerary?: Json | null; contactInfo?: Json | null };

export type FlightTicketSegment = { airline: string; airlineCode: string; flightNo: string; from: string; fromCity: string; fromAirport: string; departureTerminal: string; departure: string; to: string; toCity: string; toAirport: string; arrivalTerminal: string; arrival: string; duration: string; cabin: string; pnr: string; refundable: string };
export type FlightTicketJourney = { label: string; from: string; to: string; fromCity: string; toCity: string; departure: string; arrival: string; stops: number; segments: FlightTicketSegment[] };
export type FlightTicketPassenger = { name: string; type: string; dob: string; baggage: string; tickets: string[]; extras: string[] };
export type FlightTicket = {
  references: Array<{ transactionId: number; status: string }>;
  bookedOn: string;
  status: "confirmed" | "in_progress" | "failed";
  currency: string;
  contact: { name: string; email: string; mobile: string };
  journeys: FlightTicketJourney[];
  passengers: FlightTicketPassenger[];
  fare: { airline: number; addons: number; total: number; addonLines: Array<{ label: string; amount: number }> };
};

const text = (value: unknown) => (value === null || value === undefined ? "" : String(value)).trim();
const num = (value: unknown) => { const parsed = Number(value); return Number.isFinite(parsed) ? parsed : 0; };
const list = (value: unknown): Json[] => (Array.isArray(value) ? value as Json[] : []);
const city = (value: unknown) => { const parts = text(value).split("|").map((part) => part.trim()).filter(Boolean); return parts[parts.length - 1] || ""; };
const airport = (value: unknown) => text(value).split("|")[0].trim();
const ptcName: Record<string, string> = { ADT: "Adult", CHD: "Child", INF: "Infant" };
const cabinName: Record<string, string> = { E: "Economy", PE: "Premium Economy", B: "Business", F: "First" };

/** Supplier times are airport-local ISO strings ("2027-01-27T02:50:00"); format without time-zone shifts. */
export function ticketClock(value: string) {
  const match = value.match(/T(\d{2}):(\d{2})/);
  if (!match) return value;
  const hours = Number(match[1]);
  return `${String(hours % 12 || 12).padStart(2, "0")}:${match[2]} ${hours < 12 ? "AM" : "PM"}`;
}
export function ticketDate(value: string) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return value;
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(+match[1], +match[2] - 1, +match[3], 12)));
}

/**
 * One customer-facing ticket for a booking group (round trip = one leg,
 * domestic multi-city = several legs). Uses RetrieveBooking when available,
 * otherwise the CreateItinerary response and the traveller request.
 */
export function buildFlightTicket(legs: StoredLeg[], options: { multiCity?: boolean } = {}): FlightTicket {
  const journeys: FlightTicketJourney[] = [];
  const passengers = new Map<string, FlightTicketPassenger>();
  const addonLines: FlightTicket["fare"]["addonLines"] = [];
  let airlineFare = 0; let addons = 0;

  legs.forEach((leg, legIndex) => {
    const booking = (leg.supplierBookingResponse || leg.supplierResponse || {}) as Json;
    const trips = list(booking.Trips);
    const flights: Array<{ fuid: string; segment: FlightTicketSegment; tickets: Json[] }> = [];
    let position = 0;
    trips.forEach((trip) => list(trip.Journey).forEach((journey) => {
      const segments = list(journey.Segments).map((item) => {
        const flight = (item.Flight || item) as Json;
        const segment: FlightTicketSegment = {
          airline: text(flight.Airline).split("|")[0] || text(flight.MAC), airlineCode: text(flight.MAC || flight.VAC), flightNo: `${text(flight.MAC || flight.VAC)} ${text(flight.FlightNo)}`.trim(),
          from: text(flight.DepartureCode), fromCity: city(flight.DepAirportName), fromAirport: airport(flight.DepAirportName), departureTerminal: text(flight.DepartureTerminal), departure: text(flight.DepartureTime),
          to: text(flight.ArrivalCode), toCity: city(flight.ArrAirportName), toAirport: airport(flight.ArrAirportName), arrivalTerminal: text(flight.ArrivalTerminal), arrival: text(flight.ArrivalTime),
          duration: text(flight.Duration), cabin: cabinName[text(flight.Cabin).toUpperCase()] || text(flight.Cabin), pnr: text(flight.APNR || flight.AirlinePNR || flight.CRSPNR),
          refundable: ["Y", "R"].includes(text(flight.Refundable).toUpperCase()) ? "Refundable" : text(flight.Refundable).toUpperCase() === "N" ? "Non-refundable" : "",
        };
        flights.push({ fuid: text(flight.FUID), segment, tickets: list(flight.TicketInfo) });
        return segment;
      });
      if (!segments.length) return;
      const label = options.multiCity ? `Flight ${legIndex + 1}` : trips.length > 1 || list(trip.Journey).length > 1 ? (position === 0 ? "Onward" : "Return") : "Flight";
      position += 1;
      const first = segments[0]; const last = segments[segments.length - 1];
      journeys.push({ label, from: first.from, to: last.to, fromCity: first.fromCity, toCity: last.toCity, departure: first.departure, arrival: last.arrival, stops: segments.length - 1, segments });
    }));

    // Passengers: RetrieveBooking Pax (Pax.ID links TicketInfo, Pax.PaxID links SSR); else the request.
    const pax = list(booking.Pax).length ? list(booking.Pax) : list((leg.itinerary as Json | null)?.Travellers).map((person) => ({ ...person, PaxID: person.ID }));
    const ssr = list(booking.SSR);
    pax.forEach((person) => {
      const key = `${text(person.FName).toLowerCase()}|${text(person.LName).toLowerCase()}|${text(person.PTC)}`;
      const entry = passengers.get(key) || { name: `${text(person.Title)} ${text(person.FName)} ${text(person.LName)}`.replace(/\s+/g, " ").trim(), type: ptcName[text(person.PTC)] || text(person.PTC), dob: text(person.DOB), baggage: "", tickets: [], extras: [] };
      flights.forEach(({ fuid, segment, tickets }) => {
        const ticket = tickets.find((item) => text(item.PaxID) === text(person.ID));
        if (ticket && text(ticket.TicketNo)) entry.tickets.push(`${segment.from}-${segment.to}: ${text(ticket.TicketNo)}`);
        ssr.filter((item) => text(item.PaxId ?? item.PaxID) === text(person.PaxID) && text(item.FUID).split(",").includes(fuid)).forEach((item) => {
          if (text(item.Code).toUpperCase() === "BAG") { if (!entry.baggage) entry.baggage = text(item.Description); return; }
          if (!entry.extras.some((extra) => extra.startsWith(text(item.Description)) && extra.includes(segment.from))) entry.extras.push(`${text(item.Description)} (${segment.from}-${segment.to})${num(item.Charge) ? "" : " - included"}`);
        });
      });
      passengers.set(key, entry);
    });

    // Paid add-ons; the charged total is the supplier NetAmount stored at booking.
    ssr.filter((item) => num(item.Charge) > 0).forEach((item) => {
      const flight = flights.find(({ fuid }) => text(item.FUID).split(",").includes(fuid))?.segment;
      const label = `${text(item.Description) || text(item.Code)}${flight ? ` (${flight.from}-${flight.to})` : ""}`;
      const existing = addonLines.find((line) => line.label === label);
      if (existing) existing.amount += num(item.Charge); else addonLines.push({ label, amount: num(item.Charge) });
    });
    const legAddons = num(booking.SSRAmount);
    addons += legAddons;
    airlineFare += num(booking.AirlineNetFare) || Math.max(num(leg.amount) - legAddons, 0);
  });

  const statuses = legs.map((leg) => text(leg.status));
  const first = legs[0] || ({} as StoredLeg);
  const booking = (first.supplierBookingResponse || {}) as Json;
  // Our stored contact first: Benzy rewrites the RetrieveBooking contact name with the agency name.
  const contact = (first.contactInfo || list(booking.ContactInfo)[0] || {}) as Json;
  return {
    references: legs.map((leg) => ({ transactionId: leg.transactionId, status: text(leg.status) })),
    bookedOn: text(booking.BookingDate) || text(first.createdAt instanceof Date ? first.createdAt.toISOString() : first.createdAt),
    status: statuses.every((status) => status === "supplier_confirmed") ? "confirmed" : statuses.some((status) => /failed/.test(status)) ? "failed" : "in_progress",
    currency: text(first.currency) || "INR",
    contact: { name: `${text(contact.FName)} ${text(contact.LName)}`.trim(), email: text(contact.Email), mobile: `${text(contact.MobileCountryCode)} ${text(contact.Mobile)}`.trim() },
    journeys,
    passengers: [...passengers.values()],
    fare: { airline: airlineFare, addons, total: legs.reduce((sum, leg) => sum + num(leg.amount), 0), addonLines },
  };
}

const money = (amount: number, currency: string) => `${currency} ${Math.round(amount).toLocaleString("en-IN")}`;
const rect = (x: number, y: number, width: number, height: number, color: string) => `${color} rg ${x} ${y} ${width} ${height} re f`;

/** A4 e-ticket PDF (Helvetica, ASCII-safe) built from the same ticket view. */
/** `logos` maps an airline code (e.g. "6E") to its decoded logo; missing logos are simply left out. */
export function createFlightTicketPdf(ticket: FlightTicket, brand: { name: string; siteUrl?: string; primaryColor?: string }, logos: Record<string, PdfRgbImage> = {}) {
  const accent = (() => { const hex = (brand.primaryColor || "#0d4f8b").replace("#", ""); const value = hex.length === 6 ? hex : "0d4f8b"; return [0, 2, 4].map((i) => (parseInt(value.slice(i, i + 2), 16) / 255).toFixed(3)).join(" "); })();
  const pages: string[][] = []; let page: string[] = []; let y = 0;
  const newPage = () => { page = []; pages.push(page); y = 800; };
  const need = (height: number, bottom = 50) => { if (y - height < bottom) newPage(); };
  const write = (value: string, x: number, size = 10, bold = false, color?: string) => page.push(pdfLine(value, x, y, size, bold, color));
  newPage();
  page.push(rect(0, 772, 595, 70, accent));
  page.push(pdfLine(brand.name || "Flight booking", 40, 808, 18, true, "1 1 1"));
  page.push(pdfLine("E-TICKET / BOOKING CONFIRMATION", 40, 788, 9, false, "1 1 1"));
  page.push(pdfLine(ticket.status === "confirmed" ? "CONFIRMED" : ticket.status === "failed" ? "FAILED" : "IN PROGRESS", 470, 800, 11, true, "1 1 1"));
  y = 748;
  write(`Booking reference: ${ticket.references.map((item) => item.transactionId).join(", ")}`, 40, 10, true);
  write(`Booked on: ${ticket.bookedOn ? `${ticketDate(ticket.bookedOn)} ${ticketClock(ticket.bookedOn)}` : "-"}`, 330, 10);
  y -= 16; write(`Contact: ${[ticket.contact.name, ticket.contact.mobile, ticket.contact.email].filter(Boolean).join("  |  ")}`, 40, 9, false, "0.35 0.38 0.45");
  y -= 26;
  ticket.journeys.forEach((journey) => {
    need(40 + journey.segments.length * 62);
    page.push(rect(40, y - 6, 515, 22, "0.93 0.95 0.98"));
    write(`${journey.label.toUpperCase()}  ${journey.fromCity || journey.from} (${journey.from}) to ${journey.toCity || journey.to} (${journey.to})`, 48, 10, true);
    write(`${ticketDate(journey.departure)}  |  ${journey.stops ? `${journey.stops} stop` : "Non stop"}`, 400, 9);
    y -= 28;
    journey.segments.forEach((segment) => {
      const logo = logos[segment.airlineCode];
      if (logo) page.push(pdfPlaceImage(logo.name, 48, y - 5, 18, 18));
      write(`${segment.airline}  ${segment.flightNo}`, logo ? 72 : 48, 10, true); write(`PNR: ${segment.pnr || "pending"}`, 430, 10, true, accent); y -= 15;
      write(`${ticketClock(segment.departure)}  ${segment.from}  ${segment.fromAirport}${segment.departureTerminal ? `, T${segment.departureTerminal.replace(/^terminal\s*/i, "")}` : ""}`, 48, 9); write(ticketDate(segment.departure), 430, 9); y -= 13;
      write(`${ticketClock(segment.arrival)}  ${segment.to}  ${segment.toAirport}${segment.arrivalTerminal ? `, T${segment.arrivalTerminal.replace(/^terminal\s*/i, "")}` : ""}`, 48, 9); write(ticketDate(segment.arrival), 430, 9); y -= 13;
      write(`${segment.duration}  |  ${segment.cabin}${segment.refundable ? `  |  ${segment.refundable}` : ""}`, 48, 8, false, "0.4 0.43 0.5"); y -= 21;
    });
  });
  need(40); y -= 4; write("TRAVELLERS", 40, 11, true); y -= 18;
  ticket.passengers.forEach((person, index) => {
    need(46);
    write(`${index + 1}. ${person.name}`, 48, 10, true); write(person.type, 330, 9); write(person.baggage ? `Baggage: ${person.baggage}` : "", 400, 9); y -= 13;
    if (person.tickets.length) { write(`Ticket: ${person.tickets.join("   ")}`.slice(0, 110), 60, 8, false, "0.35 0.38 0.45"); y -= 12; }
    person.extras.forEach((extra) => { need(14); write(`+ ${extra}`.slice(0, 110), 60, 8, false, "0.35 0.38 0.45"); y -= 12; });
    y -= 4;
  });
  need(90 + ticket.fare.addonLines.length * 13); y -= 6; write("PAYMENT", 40, 11, true); y -= 18;
  write("Airline fare (incl. taxes)", 48, 10); write(money(ticket.fare.airline, ticket.currency), 450, 10); y -= 14;
  ticket.fare.addonLines.forEach((line) => { write(line.label.slice(0, 70), 60, 9, false, "0.35 0.38 0.45"); write(money(line.amount, ticket.currency), 450, 9); y -= 13; });
  if (ticket.fare.addons) { write("Add-ons", 48, 10); write(money(ticket.fare.addons, ticket.currency), 450, 10); y -= 14; }
  y -= 8;
  page.push(rect(40, y - 6, 515, 22, "0.93 0.95 0.98")); write("Total paid", 48, 11, true); write(money(ticket.fare.total, ticket.currency), 450, 11, true); y -= 34;
  need(24, 28); write("Carry a valid photo ID. Check in at least 2 hours before departure (domestic) and 3 hours (international).", 40, 8, false, "0.4 0.43 0.5"); y -= 12;
  if (brand.siteUrl) write(brand.siteUrl, 40, 8, false, "0.4 0.43 0.5");
  return buildMultiPagePdf(pages, undefined, Object.values(logos));
}

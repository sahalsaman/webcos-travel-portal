import { fail } from "@/lib/api";
import { getBrand, getBusiness } from "@/lib/business";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";
import { flightBookingGroup, flightReference } from "@/lib/flight-booking-lifecycle";
import { buildFlightTicket, createFlightTicketPdf } from "@/lib/flight-ticket";
import { loadAirlineLogos } from "@/lib/airline-logos";

/** Downloadable e-ticket PDF. Access needs the transaction ID and its supplier TUI, like the status page. */
export async function GET(request: Request) {
  try {
    const business = await getBusiness();
    const query = new URL(request.url).searchParams;
    const transactionId = Number(query.get("transactionId"));
    const tui = query.get("tui") || "";
    if (!transactionId || !tui) return fail("Flight booking reference is incomplete", 422);
    const FlightBookings = await tenantModel(FlightBooking);
    const booking = await FlightBookings.collection.findOne({ businessId: business._id, transactionId, ...flightReference(tui) });
    if (!booking) return fail("Flight booking was not found", 404);
    const legs = await flightBookingGroup(FlightBookings.collection as never, business._id, booking as never);
    const ticket = buildFlightTicket(legs as never, { multiCity: Boolean((booking as { groupId?: string }).groupId) });
    const logos = await loadAirlineLogos(ticket.journeys.flatMap((journey) => journey.segments.map((segment) => segment.airlineCode)));
    const pdf = createFlightTicketPdf(ticket, await getBrand(), logos);
    return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="e-ticket-${transactionId}.pdf"`, "Cache-Control": "private, no-store" } });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Unable to create the e-ticket", 502);
  }
}

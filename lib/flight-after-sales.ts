import { BenzyError, callBenzyFlight } from "@/lib/benzy-flight";

type Json = Record<string, unknown>;
const list = (value: unknown): Json[] => (Array.isArray(value) ? value as Json[] : []);
const text = (value: unknown) => (value === null || value === undefined ? "" : String(value)).trim();

/** The parts of a stored FlightBooking the after-sales flow needs. */
export type AfterSalesBooking = {
  _id: unknown;
  businessId?: unknown;
  transactionId: number;
  supplierTui: string;
  status?: string;
  paymentStatus?: string;
  cancellation?: Json | null;
  reissuedToTransactionId?: number | null;
  refTransactionId?: number | null;
};

export type AfterSalesSettings = {
  /** OnlineReIssueEnabledAirlines: providers that support online reissue. */ onlineReissue: Set<string>;
  /** AutoCancelEnabled: providers cancelled instantly; others answer "Cancel Requested". */ autoCancel: Set<string>;
  /** AutoRefundEnabled: providers whose refund amount Benzy settles automatically. */ autoRefund: Set<string>;
  /** EnableReissueCancelProviders: providers whose REISSUED tickets can be cancelled online. */ reissueCancel: Set<string>;
  /** RevampEnabledCancelItineraries contains FLT: flight cancellation is enabled on the account. */ flightCancelEnabled: boolean;
};

// WebSettings is account-level configuration; one read per agency per hour is plenty.
const settingsCache = new Map<string, { at: number; value: AfterSalesSettings }>();

/**
 * Benzy WebSettings lists which providers support online reissue
 * ("OnlineReIssueEnabledAirlines") and automatic cancellation ("AutoCancelEnabled").
 * Keys can repeat, so every value for a key is merged.
 */
export async function afterSalesSettings(businessKey: string, tui: string): Promise<AfterSalesSettings> {
  const cached = settingsCache.get(businessKey);
  if (cached && Date.now() - cached.at < 3_600_000) return cached.value;
  const response = await callBenzyFlight("web-settings", { TUI: tui }) as Json;
  const values = (key: string) => new Set(list(response.Settings).filter((item) => text(item.Key).toLowerCase() === key.toLowerCase()).flatMap((item) => text(item.Value).split(",")).map((code) => code.trim().toUpperCase()).filter(Boolean));
  const cancelItineraries = values("RevampEnabledCancelItineraries");
  const value: AfterSalesSettings = {
    onlineReissue: values("OnlineReIssueEnabledAirlines"),
    autoCancel: values("AutoCancelEnabled"),
    autoRefund: values("AutoRefundEnabled"),
    reissueCancel: values("EnableReissueCancelProviders"),
    // Older accounts may not send the key: treat a missing list as enabled.
    flightCancelEnabled: cancelItineraries.size === 0 || cancelItineraries.has("FLT"),
  };
  settingsCache.set(businessKey, { at: Date.now(), value });
  return value;
}

export async function retrieveSupplierBooking(booking: Pick<AfterSalesBooking, "transactionId" | "supplierTui">) {
  return await callBenzyFlight("retrieve-booking", { ReferenceType: "T", ServiceType: "FLT", TUI: booking.supplierTui, ReferenceNumber: String(booking.transactionId) }) as Json;
}

/** Provider codes of a retrieved booking: the journey Provider (e.g. "6E", "S6E") and each segment's airline (VAC). */
function providers(retrieved: Json) {
  const codes = new Set<string>();
  list(retrieved.Trips).forEach((trip) => list(trip.Journey).forEach((journey) => {
    if (text(journey.Provider)) codes.add(text(journey.Provider).toUpperCase());
    list(journey.Segments).forEach((segment) => { const vac = text((segment.Flight as Json | undefined)?.VAC); if (vac) codes.add(vac.toUpperCase()); });
  }));
  return [...codes];
}

/** Journeys of a retrieved booking, for display and for choosing what to reissue. */
export function supplierJourneys(retrieved: Json) {
  return list(retrieved.Trips).flatMap((trip) => list(trip.Journey).map((journey) => {
    const segments = list(journey.Segments).map((segment) => (segment.Flight || {}) as Json);
    const first = segments[0] || {};
    const last = segments[segments.length - 1] || {};
    return {
      from: text(first.DepartureCode), to: text(last.ArrivalCode), departure: text(first.DepartureTime), arrival: text(last.ArrivalTime),
      airline: text(first.VAC), provider: text(journey.Provider), flightNos: segments.map((flight) => `${text(flight.VAC)} ${text(flight.FlightNo)}`.trim()),
    };
  }));
}

/** Supplier times are airport-local ("2027-01-02T13:30:00"); treat them as IST-ish local time for "is it in the future". */
const departed = (departure: string) => !departure || new Date(`${departure.slice(0, 19)}+05:30`).getTime() <= Date.now();

export type AfterSalesOptions = {
  canCancel: boolean;
  canReissue: boolean;
  autoCancel: boolean;
  /** Benzy settles the refund amount automatically (AutoRefundEnabled). */ autoRefund: boolean;
  reissue: { paxwise: boolean; journeywise: boolean; cabinwise: boolean };
  /** Reissue must change every journey together (no Journeywise and more than one journey). */
  fullReissueOnly: boolean;
  cancellation: Json | null;
  reason: string;
  journeys: ReturnType<typeof supplierJourneys>;
};

/** What the traveller or agency may do with a ticketed booking right now. */
export function afterSalesOptions(booking: AfterSalesBooking, retrieved: Json, settings: AfterSalesSettings): AfterSalesOptions {
  const journeys = supplierJourneys(retrieved);
  const codes = providers(retrieved);
  const flags = (list(retrieved.Reissue)[0] || {}) as Json;
  const reissue = { paxwise: flags.Paxwise === true, journeywise: flags.Journeywise === true, cabinwise: flags.Cabinwise === true };
  const ticketed = booking.status === "supplier_confirmed";
  const cancellationOpen = ["cancellation_requested", "cancelled", "reissued"].includes(String(booking.status));
  const future = journeys.some((journey) => !departed(journey.departure));
  // WebSettings OnlineReIssueEnabledAirlines says whether the provider reissues
  // online at all. Benzy support (Dec 2026): a false flag in RetrieveBooking
  // "Reissue" means that PARTIAL reissue is not supported, so the booking can
  // only be reissued in full — every passenger and, without Journeywise, every
  // journey together (the storefront then asks new dates for all journeys).
  const onlineProvider = codes.some((code) => settings.onlineReissue.has(code));
  const reissueSupported = onlineProvider;
  const reason = cancellationOpen ? "This booking is already cancelled or changed." : !ticketed ? "Only ticketed bookings can be changed." : !future ? "The flight has already departed." : "";
  // A reissued ticket (this booking replaced an earlier one) can be cancelled
  // online only for providers in EnableReissueCancelProviders.
  const reissuedTicket = Number(booking.refTransactionId || 0) > 0 || list(retrieved.Trips).some((trip) => list(trip.Journey).some((journey) => Number(journey.RefTransactionID || 0) > 0));
  const cancelBlocked = !settings.flightCancelEnabled ? "Online cancellation is not enabled for flights on this account. Please contact the agency."
    : reissuedTicket && !codes.some((code) => settings.reissueCancel.has(code)) ? "This ticket was changed (reissued); the airline does not allow cancelling a changed ticket online. Please contact the agency."
    : "";
  return {
    canCancel: !reason && !cancelBlocked,
    canReissue: !reason && reissueSupported && !booking.reissuedToTransactionId,
    autoCancel: codes.some((code) => settings.autoCancel.has(code)),
    autoRefund: codes.some((code) => settings.autoRefund.has(code)),
    reissue,
    fullReissueOnly: journeys.length > 1 && !reissue.journeywise,
    cancellation: booking.cancellation ?? null,
    reason: reason || cancelBlocked,
    journeys,
  };
}

/**
 * Benzy Cancel: one request per TransactionID listing every segment PNR with
 * each passenger's Pax ID (RetrieveBooking Pax[].ID) and ticket number.
 * Auto-cancel providers answer success/failure at once; for the rest Benzy
 * replies "Cancel Requested" and finishes the cancellation in its back office,
 * so RetrieveBooking is read again for the final state.
 */
export async function cancelSupplierBooking(booking: AfterSalesBooking, retrieved: Json, remarks: string, autoCancel: boolean) {
  const paxIds = list(retrieved.Pax).map((pax) => Number(pax.ID)).filter(Boolean);
  const trips = list(retrieved.Trips).map((trip) => ({
    Journey: list(trip.Journey).map((journey) => ({
      Segments: list(journey.Segments).map((segment) => {
        const flight = (segment.Flight || {}) as Json;
        const tickets = list(flight.TicketInfo);
        return {
          CRSPNR: text(flight.CRSPNR) || text(flight.APNR),
          Pax: paxIds.map((id) => ({ ID: id, Ticket: text(tickets.find((ticket) => Number(ticket.PaxID) === id)?.TicketNo) })),
        };
      }),
    })),
  }));
  let response: Json;
  try {
    response = await callBenzyFlight("cancel", { TUI: text(retrieved.TUI) || booking.supplierTui, TransactionID: booking.transactionId, ClientIP: "", Remarks: remarks.slice(0, 200), Trips: trips }) as Json;
  } catch (error) {
    if (!(error instanceof BenzyError)) throw error;
    // 1108 "Cancellation request already exists": an earlier request is with Benzy — treat as requested.
    if (error.code === "1108") response = { ...(error.body ?? {}), Msg: ["Cancel Requested (a cancellation request already exists)"] };
    // Any other refusal (e.g. Code 5003): nothing changed with the airline.
    else return { status: "failed" as const, message: `The airline system could not cancel this booking online (${error.message}${error.code ? `, code ${error.code}` : ""}).`, cancellationId: null, refundAmount: null, response: error.body ?? {}, after: null };
  }
  const message = [response.Msg].flat().map(text).filter(Boolean).join(" ");
  const failed = /fail/i.test(message);
  let after: Json | null = null;
  try { after = await retrieveSupplierBooking({ transactionId: booking.transactionId, supplierTui: text(response.TUI) || booking.supplierTui }); } catch { after = null; }
  const refundAmount = after && after.RefundAmount !== null && after.RefundAmount !== undefined ? Number(after.RefundAmount) : null;
  const status: "failed" | "cancelled" | "requested" = failed ? "failed" : autoCancel || refundAmount !== null ? "cancelled" : "requested";
  return { status, message: message || (status === "requested" ? "Cancel Requested" : ""), cancellationId: Number(response.CancellationID || after?.CancellationID || 0) || null, refundAmount, response, after };
}

/**
 * Re-reads a pending cancellation. Benzy reports the outcome through
 * RetrieveBooking: a CancellationID with a RefundAmount means it is done.
 */
export function cancellationSettled(after: Json) {
  const refundAmount = after.RefundAmount !== null && after.RefundAmount !== undefined ? Number(after.RefundAmount) : null;
  return { settled: Number(after.CancellationID || 0) > 0 && refundAmount !== null, refundAmount };
}

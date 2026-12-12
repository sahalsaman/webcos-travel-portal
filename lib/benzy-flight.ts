import { getBusiness, getBusinessCredentials } from "@/lib/business";
import { benzyRecorderEnabled, recordBenzyCall } from "@/lib/benzy-call-recorder";

type Json = Record<string, unknown>;
export const BENZY_FLIGHT_ACTIONS = ["web-settings", "get-exp-search", "smart-pricer", "get-s-pricer", "travel-checklist", "create-itinerary", "start-pay", "itinerary-status", "cancel", "retrieve-booking", "seat-layout", "flight-info", "ssr", "fare-rule", "get-bookings"] as const;
export type BenzyFlightAction = (typeof BENZY_FLIGHT_ACTIONS)[number];
const actionPaths: Record<BenzyFlightAction, string> = {
  "web-settings": "/Utils/WebSettings", "get-exp-search": "/Flights/GetExpSearch", "smart-pricer": "/Flights/SmartPricer", "get-s-pricer": "/Flights/GetSPricer", "travel-checklist": "/Utils/GetTravelCheckList", "create-itinerary": "/Flights/CreateItinerary", "start-pay": "/Payment/StartPay", "itinerary-status": "/Payment/GetItineraryStatus", cancel: "/flights/cancel", "retrieve-booking": "/Utils/RetrieveBooking", "seat-layout": "/Flights/SeatLayout", "flight-info": "/Flights/FlightInfo", ssr: "/Flights/SSR", "fare-rule": "/Flights/FareRule", "get-bookings": "/Utils/GetBookings",
};
type Signature = { token: string; tui: string; encryptedClientId: string };
let tokenCache: { value: Signature; expiresAt: number; business: string } | null = null;

// Keep gateway diagnostics useful without ever writing authentication, card,
// or other payment credentials into the server log.
function safeSupplierLog(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(safeSupplierLog);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value as Json).map(([key, item]) => [
    key,
    /token|authorization|password|apikey|secret|cvv|card.?number|browserkey/i.test(key) ? "[redacted]" : safeSupplierLog(item),
  ]));
}

function safeHeaders(headers: Record<string, string>) {
  return Object.fromEntries(Object.entries(headers).map(([key, value]) => [
    key,
    /authorization|token|cookie|apikey|secret|password/i.test(key) ? "[redacted]" : value,
  ]));
}

// Seat maps and search results are hundreds of KB; logging them whole filled
// the dev log and the disk. Keep the start of each payload for diagnostics.
const MAX_LOG_CHARS = 4_000;
async function recordCall(label: string, url: string, status: number, payload: unknown, response: unknown) {
  if (!benzyRecorderEnabled) return;
  try {
    const business = await getBusiness();
    recordBenzyCall({ at: new Date().toISOString(), business: business.slug, label, url, status, request: safeSupplierLog(payload), response: safeSupplierLog(response) });
  } catch { /* diagnostics only */ }
}

function logSupplierCall(stage: "request" | "response" | "error", label: string, details: Record<string, unknown>) {
  const text = JSON.stringify(safeSupplierLog(details));
  console.info(`[benzy:${label}] ${stage}`, text.length > MAX_LOG_CHARS ? `${text.slice(0, MAX_LOG_CHARS)}… [${text.length - MAX_LOG_CHARS} more chars]` : text);
}

async function config() {
  const credential = (await getBusinessCredentials()).find((item) => item.platform === "FLIGHT_API");
  if (!credential?.apikey || !credential.secretKey || !credential.name) throw new Error("Configure the Benzy flight API credentials first");
  const baseUrl = "https://b2bapiflights.benzyinfotech.com";
  const searchUrl = `${baseUrl}/flights/ExpressSearch`;
  const signatureUrl = credential.url || "https://b2bapiutils.benzyinfotech.com/Utils/Signature";
  // WebSettings lives on the Utils host ({UtilsURL}); every other operation on {FlightURL}.
  let utilsUrl = "https://b2bapiutils.benzyinfotech.com";
  try { utilsUrl = new URL(signatureUrl).origin; } catch { /* keep the default Utils host */ }
  return { credential, signatureUrl, searchUrl, resultUrl: `${baseUrl}/flights/GetExpSearch`, baseUrl, utilsUrl };
}

async function getToken(): Promise<Signature> {
  const { credential, signatureUrl } = await config();
  const cacheKey = `${credential.name}:${credential.apikey}`;
  if (tokenCache?.business === cacheKey && tokenCache.expiresAt > Date.now()) return tokenCache.value;
  const payload = { MerchantID: credential.merchantId || "300", ApiKey: credential.apikey, ClientID: credential.name, Password: credential.secretKey, AgentCode: "", BrowserKey: credential.browserKey || "", Key: credential.signatureKey || "" };
  const requestHeaders = { "Content-Type": "application/json" };
  // The signature "Key" is a credential; "Key" elsewhere (WebSettings) is not.
  const loggedPayload = { ...payload, Key: payload.Key ? "[redacted]" : "" };
  logSupplierCall("request", "signature", { url: signatureUrl, headers: safeHeaders(requestHeaders), payload: loggedPayload });
  const response = await fetch(signatureUrl, { method: "POST", headers: requestHeaders, body: JSON.stringify(payload), cache: "no-store" });
  const raw = await response.text();
  let body: Json;
  try { body = JSON.parse(raw) as Json; } catch { throw new Error(`Benzy signature service returned a non-JSON response (${response.status})`); }
  logSupplierCall("response", "signature", { url: signatureUrl, status: response.status, response: body });
  await recordCall("signature", signatureUrl, response.status, loggedPayload, body);
  if (!response.ok) throw new Error(String(body.message || "Unable to generate flight API token"));
  const nested = body.data as Json | undefined;
  const token = [body.token, body.Token, body.access_token, nested?.token, nested?.Token].find((item): item is string => typeof item === "string" && item.length > 0);
  if (!token) throw new Error("Flight API did not return a signature token");
  const tui = [body.TUI, body.tui, nested?.TUI, nested?.tui].find((item): item is string => typeof item === "string") || "";
  // Benzy support: the Cancel request needs the ENCRYPTED ClientID that the
  // Signature response returns, not the plain ClientID used everywhere else.
  const encryptedClientId = [body.ClientID, body.ClientId, nested?.ClientID].find((item): item is string => typeof item === "string" && item.length > 0) || "";
  const value = { token, tui, encryptedClientId };
  tokenCache = { value, business: cacheKey, expiresAt: Date.now() + 25 * 60 * 1000 };
  return value;
}

/** Development only: forget the cached Signature so the next call starts a new supplier session (certification logs). */
export function resetBenzyTokenForDev() {
  if (process.env.NODE_ENV !== "production") tokenCache = null;
}

/** A supplier rejection that keeps Benzy's Code (e.g. 1500 fare change, 6688 duplicate) for the caller. */
export class BenzyError extends Error {
  constructor(message: string, readonly code: string, readonly body: Json | null) { super(message); this.name = "BenzyError"; }
}

const supplierMessage = (body: Json, fallback: string) => {
  const msg = Array.isArray(body.Msg) ? body.Msg.filter((item) => typeof item === "string").join(" ") : body.Msg;
  return String(body.message || msg || fallback);
};

async function benzyJson(url: string, token: string, payload: Json, label: string, acceptedCodes: string[] = []) {
  const requestHeaders = { "Content-Type": "application/json", Authorization: token };
  logSupplierCall("request", label, { url, headers: safeHeaders(requestHeaders), payload });
  const response = await fetch(url, { method: "POST", headers: requestHeaders, body: JSON.stringify(payload), cache: "no-store" });
  const raw = await response.text();
  let body: Json;
  try { body = JSON.parse(raw) as Json; } catch { logSupplierCall("error", label, { url, status: response.status, response: raw.slice(0, 2_000) }); await recordCall(label, url, response.status, payload, raw.slice(0, 2_000)); throw new Error(`${label} returned a non-JSON response (${response.status})`); }
  const code = body.Code === undefined || body.Code === null ? "" : String(body.Code);
  const accepted = !code || code === "200" || acceptedCodes.includes(code);
  logSupplierCall(response.ok && accepted ? "response" : "error", label, { url, status: response.status, response: body });
  await recordCall(label, url, response.status, payload, body);
  if (!response.ok || !accepted) throw new BenzyError(supplierMessage(body, `${label} failed`), code || String(response.status), body);
  return body;
}

export async function searchBenzyFlights(payload: Json): Promise<Json> {
  const { credential, searchUrl, resultUrl } = await config();
  const signature = await getToken();
  // Benzy routes one-way and return searches through different supplier sources.
  // Enforce this on the server so a stale storefront bundle cannot submit a
  // one-way (`CF`) request with a return date.
  const trips = Array.isArray(payload.Trips) ? payload.Trips : [];
  const isMultiCity = trips.length > 1;
  const isRoundTrip = trips.some((trip) => typeof trip === "object" && trip !== null && typeof (trip as Json).ReturnDate === "string" && Boolean((trip as Json).ReturnDate));
  const requestedFareType = String(payload.FareType || "").toUpperCase();
  // Benzy's documented domestic multi-city flow is a set of independent
  // one-way searches and bookings. Preserve each leg's result/TUI instead of
  // sending an unsupported MC fare type or several ON trips in one request.
  if (isMultiCity) {
    const legs = await Promise.all(trips.map((trip) => searchBenzyFlights({
      ...payload,
      FareType: "ON",
      Source: "CF",
      Trips: [trip],
    })));
    return {
      Code: "200",
      MultiCity: true,
      TUI: legs.map((leg) => leg.TUI).find((tui): tui is string => typeof tui === "string" && tui.length > 0) || "",
      Trips: legs,
    };
  }
  if ((requestedFareType === "RT" || requestedFareType === "RS") && !isRoundTrip) {
    throw new Error("A return date is required for a round-trip flight search.");
  }
  const normalizedTrips = trips.map((trip) => {
    if (!trip || typeof trip !== "object") return trip;
    return { ...(trip as Json), ReturnDate: isRoundTrip ? String((trip as Json).ReturnDate || "") : "" };
  });
  // Benzy validates FareType and ReturnDate together. ON must always have an
  // empty return date; normal/special returns use RT/RS respectively.
  const fareType = isRoundTrip ? (requestedFareType === "RS" ? "RS" : "RT") : "ON";
  const accepted = await benzyJson(searchUrl, signature.token, { ...payload, FareType: fareType, Trips: normalizedTrips, Source: isRoundTrip ? "LV" : "CF", TUI: payload.TUI || signature.tui, ClientID: credential.name }, "Benzy flight search");
  const tui = typeof accepted.TUI === "string" ? accepted.TUI : "";
  if (!tui) throw new Error("Benzy flight search did not return a TUI");

  // ExpressSearch only acknowledges the request. GetExpSearch returns the actual itineraries.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const results = await benzyJson(resultUrl, signature.token, { ClientID: credential.name, TUI: tui }, "Benzy flight results");
    if (results.Completed === true || results.Completed === "True" || results.Completed === "true") return results;
    await new Promise((resolve) => setTimeout(resolve, 750));
  }
  throw new Error("Flight search is taking longer than expected. Please try again.");
}

/** Calls a documented Benzy post-search endpoint using the current tenant's credentials. */
export async function callBenzyFlight(action: BenzyFlightAction, payload: Json) {
  const { credential, baseUrl, utilsUrl } = await config();
  const signature = await getToken();
  const trips = Array.isArray(payload.Trips) ? payload.Trips : undefined;
  // Supplier guidance: SmartPricer requires SS mode and Source SF. SSR and SeatLayout must
  // be requested after pricing with a blank Index (the pricing TUI identifies
  // the selected itinerary).
  const normalizedPayload: Json = {
    ...payload,
    // Benzy certification: SmartPricer runs in SS mode with Source "SF"; another
    // source causes SSR and GetSPricer issues.
    ...(action === "smart-pricer" ? { Mode: "SS", Source: "SF" } : {}),
    ...((action === "ssr" || action === "seat-layout") && trips ? {
      Trips: trips.map((trip) => typeof trip === "object" && trip !== null ? { ...(trip as Json), Index: "" } : trip),
    } : {}),
  };
  try {
    // StartPay answers 6033 (Booking in Progress) for asynchronous bookings;
    // GetItineraryStatus then decides the outcome. GetSPricer answers 1500
    // with the new live fare, which the storefront must show for approval.
    // Cancel answers 1905 "Cancel Requested" for providers that are not auto-cancelled.
    const acceptedCodes = action === "start-pay" ? ["6033"] : action === "get-s-pricer" || action === "smart-pricer" ? ["1500"] : action === "cancel" ? ["1905"] : [];
    const result = await benzyJson(`${action === "web-settings" ? utilsUrl : baseUrl}${actionPaths[action]}`, signature.token, { ...normalizedPayload, ClientID: action === "cancel" && signature.encryptedClientId ? signature.encryptedClientId : credential.name, ...(action === "start-pay" && !normalizedPayload.BrowserKey ? { BrowserKey: credential.browserKey || "" } : {}) }, `Benzy ${action}`, acceptedCodes);
    if (action === "start-pay") console.info("[benzy:start-pay] supplier response", JSON.stringify(safeSupplierLog(result)));
    return result;
  } catch (error) {
    if (action === "start-pay") console.error("[benzy:start-pay] supplier error", error instanceof Error ? error.message : "Unknown supplier error");
    throw error;
  }
}

/**
 * Development-only record of Benzy supplier calls, used to attach the exact
 * request/response payloads to the certification test-case logs. Disabled in
 * production. Payloads are recorded after credential redaction.
 */
export type RecordedBenzyCall = { at: string; business: string; label: string; url: string; status: number; request: unknown; response: unknown };

const MAX_CALLS = 500;
const MAX_RESPONSE_CHARS = 60_000;
const store = globalThis as typeof globalThis & { __benzyCalls?: RecordedBenzyCall[] };
export const benzyRecorderEnabled = process.env.NODE_ENV !== "production";

export function recordBenzyCall(call: RecordedBenzyCall) {
  if (!benzyRecorderEnabled) return;
  const text = JSON.stringify(call.response);
  const response = text && text.length > MAX_RESPONSE_CHARS ? `${text.slice(0, MAX_RESPONSE_CHARS)}… [${text.length - MAX_RESPONSE_CHARS} more chars truncated]` : call.response;
  const calls = (store.__benzyCalls ??= []);
  calls.push({ ...call, response });
  if (calls.length > MAX_CALLS) calls.splice(0, calls.length - MAX_CALLS);
}

export function benzyCallsSince(business: string, since: string) {
  const from = Date.parse(since) || 0;
  return (store.__benzyCalls || []).filter((call) => call.business === business && Date.parse(call.at) >= from);
}

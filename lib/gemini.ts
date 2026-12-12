import { getBusinessCredentials } from "@/lib/business";

/** Calls the agency's Gemini key and parses a JSON answer. Throws Error with a user-facing message. */
export async function geminiJson<T = Record<string, unknown>>(prompt: string, extraParts: Array<Record<string, unknown>> = [], timeoutMs = 60_000): Promise<T> {
  const key = (await getBusinessCredentials()).find((item) => item.platform === "GEMINI_AI")?.apikey?.trim();
  if (!key) throw new Error("Add your Gemini AI API key in Settings → Integrations before using AI");
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.1-flash-lite";
  let response: Response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: prompt }, ...extraParts] }], generationConfig: { temperature: 0.2, responseMimeType: "application/json" } }),
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "TimeoutError") throw new Error("AI took too long to respond. Please try a shorter request.");
    throw error;
  }
  const raw = await response.text();
  let data: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; error?: { message?: string } } = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { throw new Error("AI returned an invalid response. Please try again."); }
  if (!response.ok) throw new Error(data.error?.message || "AI could not process this request");
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("").trim();
  if (!text) throw new Error("AI did not return a response");
  try { return JSON.parse(text.replace(/^```json\s*|\s*```$/g, "")) as T; } catch { throw new Error("AI returned an unreadable draft. Please try again."); }
}

export const text = (value: unknown) => typeof value === "string" ? value.trim() : typeof value === "number" ? String(value) : "";
export const amount = (value: unknown) => { const parsed = Number(String(value ?? "").replace(/[^0-9.]/g, "")); return Number.isFinite(parsed) ? Math.round(parsed) : 0; };
export const textList = (value: unknown) => Array.isArray(value) ? value.map(text).filter(Boolean) : [];
/** "MM-DD" or "YYYY-MM-DD" → "YYYY-MM-DD" (seasons repeat every year; the year is only a placeholder). */
export function seasonDate(value: unknown) {
  const raw = text(value);
  const full = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (full) return raw;
  const short = raw.match(/^(\d{2})-(\d{2})$/);
  return short ? `${new Date().getFullYear()}-${short[1]}-${short[2]}` : "";
}

/** A season's start/end dates; a season crossing New Year ends in the following year (only month/day are used for pricing). */
export function seasonRange(start: unknown, end: unknown): [string, string] {
  const from = seasonDate(start), to = seasonDate(end);
  if (!from || !to) return [from, to];
  if (to.slice(5) >= from.slice(5)) return [from, `${from.slice(0, 4)}${to.slice(4)}`];
  return [from, `${Number(from.slice(0, 4)) + 1}${to.slice(4)}`];
}

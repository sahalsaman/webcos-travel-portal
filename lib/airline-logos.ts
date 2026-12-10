import { decodePng, type PdfRgbImage } from "@/lib/simple-pdf";

/** Same public logo source the storefront uses for flight results. */
export const airlineLogoUrl = (code: string) => `https://images.kiwi.com/airlines/64/${encodeURIComponent(code)}.png`;

// Logos rarely change; keep decoded copies (and misses) for the life of the process.
const cache = new Map<string, PdfRgbImage | null>();

/** Airline code → decoded logo for the e-ticket PDF. Unknown or unreachable logos are skipped. */
export async function loadAirlineLogos(codes: string[]): Promise<Record<string, PdfRgbImage>> {
  const unique = [...new Set(codes.map((code) => code.trim().toUpperCase()).filter((code) => /^[A-Z0-9]{2,3}$/.test(code)))];
  await Promise.all(unique.filter((code) => !cache.has(code)).map(async (code) => {
    try {
      const response = await fetch(airlineLogoUrl(code), { signal: AbortSignal.timeout(4000) });
      cache.set(code, response.ok ? decodePng(Buffer.from(await response.arrayBuffer()), `Logo${code}`) : null);
    } catch {
      cache.set(code, null);
    }
  }));
  return Object.fromEntries(unique.flatMap((code) => { const logo = cache.get(code); return logo ? [[code, logo]] : []; }));
}

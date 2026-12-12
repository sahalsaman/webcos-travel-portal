/** Benzy airport list (`/api/storefront/flights/airports` returns { text }) parsed into airports. */
export type Airport = { code: string; city: string; name: string; country?: string };

export function parseAirports(text: string): Airport[] {
  let source: unknown = text;
  try { source = JSON.parse(text); } catch { /* plain text list */ }
  const records: Array<Record<string, unknown>> = Array.isArray((source as { Airports?: unknown[] })?.Airports)
    ? (source as { Airports: Array<Record<string, unknown>> }).Airports
    : text.split(/\r?\n/).map((line) => ({ Code: line.match(/\b[A-Z]{3}\b/)?.[0], Name: line }));
  const seen = new Set<string>();
  return records.flatMap((record) => {
    const code = String(record.Code || "").toUpperCase();
    if (!/^[A-Z]{3}$/.test(code) || seen.has(code)) return [];
    seen.add(code);
    const city = String(record.CityName || record.City || record.Name || code);
    const name = String(record.AirportName || record.Name || city);
    return [{ code, city, name, ...(record.Country ? { country: String(record.Country) } : {}) }];
  });
}

// Current and old Indian city names, so "Kochi" finds COK (listed as Cochin).
const CITY_ALIASES: Record<string, string[]> = {
  kochi: ["cochin"], cochin: ["kochi"], bengaluru: ["bangalore"], bangalore: ["bengaluru"], thiruvananthapuram: ["trivandrum"], trivandrum: ["thiruvananthapuram"],
  kozhikode: ["calicut"], calicut: ["kozhikode"], mumbai: ["bombay"], kolkata: ["calcutta"], chennai: ["madras"], mangaluru: ["mangalore"], mangalore: ["mangaluru"],
  puducherry: ["pondicherry"], varanasi: ["benares"], gurugram: ["gurgaon"], prayagraj: ["allahabad"], mysuru: ["mysore"], belagavi: ["belgaum"], hubballi: ["hubli"],
  kannur: ["cannanore"], vadodara: ["baroda"], goa: ["dabolim", "mopa"], delhi: ["new delhi"],
};

/** Airports matching a search: exact code / city first, Indian airports before others. */
export function matchAirports(airports: Airport[], query: string, limit = 8) {
  const text = query.trim().toLowerCase();
  if (!text) return [];
  const terms = [text, ...(CITY_ALIASES[text] ?? [])];
  const score = (airport: Airport) => {
    const code = airport.code.toLowerCase(); const city = airport.city.toLowerCase(); const haystack = `${city} ${airport.name.toLowerCase()} ${code}`;
    const base = terms.some((term) => code === term) ? 0 : terms.some((term) => city === term) ? 1 : terms.some((term) => city.startsWith(term)) ? 2 : terms.some((term) => haystack.includes(term)) ? 3 : 9;
    return base * 2 + (/india/i.test(airport.country || "") ? 0 : 1);
  };
  return airports.map((airport) => ({ airport, rank: score(airport) })).filter((item) => item.rank < 18).sort((a, b) => a.rank - b.rank).slice(0, limit).map((item) => item.airport);
}

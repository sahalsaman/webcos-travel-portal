"use client";

import { useEffect, useMemo, useState } from "react";
import { Plane, X } from "lucide-react";
import { Input } from "@/components/input";
import { matchAirports, parseAirports, type Airport } from "@/lib/airports";

let airportList: Promise<Airport[]> | null = null;
/** Benzy airport list, loaded once per page. */
function loadAirports() {
  airportList ??= fetch("/api/storefront/flights/airports").then((response) => response.json()).then((payload) => parseAirports(String(payload?.data?.text || ""))).catch(() => { airportList = null; return []; });
  return airportList;
}

/** Searchable airport picker; value is the IATA code ("" = none). */
export function AirportSelect({ value, onChange, placeholder = "Search city or airport code" }: { value: string; onChange: (code: string) => void; placeholder?: string }) {
  const [airports, setAirports] = useState<Airport[]>([]);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  useEffect(() => { let active = true; void loadAirports().then((list) => { if (active) setAirports(list); }); return () => { active = false; }; }, []);
  const selected = airports.find((airport) => airport.code === value);
  const matches = useMemo(() => matchAirports(airports, query, 8), [airports, query]);

  if (value && !open) {
    return (
      <div className="flex h-10 items-center justify-between gap-2 rounded-md border bg-background px-3 text-sm">
        <button type="button" className="flex min-w-0 items-center gap-2 text-left" onClick={() => { setQuery(""); setOpen(true); }}>
          <Plane className="size-4 shrink-0 text-primary" /><span className="truncate"><b>{value}</b>{selected ? ` · ${selected.city} — ${selected.name}` : ""}</span>
        </button>
        <button type="button" aria-label="Clear airport" onClick={() => onChange("")} className="rounded p-0.5 text-muted-foreground hover:bg-muted"><X className="size-4" /></button>
      </div>
    );
  }
  return (
    <div className="relative">
      <Input autoFocus={open} value={query} placeholder={airports.length ? placeholder : "Loading airports…"} onFocus={() => setOpen(true)} onBlur={() => window.setTimeout(() => setOpen(false), 150)} onChange={(event) => setQuery(event.target.value)} />
      {open && matches.length ? (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-md border bg-popover py-1 shadow-lg">
          {matches.map((airport) => (
            <button key={airport.code} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => { onChange(airport.code); setOpen(false); setQuery(""); }} className="block w-full px-3 py-2 text-left text-sm hover:bg-muted">
              <b>{airport.code}</b> · {airport.city}<span className="block text-xs text-muted-foreground">{airport.name}{airport.country ? `, ${airport.country}` : ""}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

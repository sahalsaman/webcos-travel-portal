"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/button";
import { Input } from "@/components/input";

export type PickerItem = { id: string; title: string; subtitle?: string; meta?: string; image?: string; disabled?: boolean };

/** Searchable popup list for choosing an inventory item (hotel, transport, activity). */
export function PickerDialog({ title, items, emptyText, onPick, onClose, footer }: { title: string; items: PickerItem[]; emptyText: string; onPick: (id: string) => void; onClose: () => void; footer?: React.ReactNode }) {
  const [query, setQuery] = useState("");
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [onClose]);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (needle ? items.filter((item) => `${item.title} ${item.subtitle ?? ""}`.toLowerCase().includes(needle)) : items).slice(0, 60);
  }, [items, query]);
  const first = matches.find((item) => !item.disabled);
  return (
    <div className="fixed inset-0 z-[100] grid place-items-center p-4">
      <button type="button" className="absolute inset-0 bg-black/45" aria-label="Close" onClick={onClose} />
      <section role="dialog" aria-modal="true" aria-label={title} className="relative z-10 flex max-h-[80vh] w-full max-w-lg flex-col rounded-2xl border bg-background shadow-2xl">
        <header className="flex items-center justify-between gap-3 border-b p-4"><h3 className="font-bold">{title}</h3><Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}><X className="size-4" /></Button></header>
        <div className="p-4 pb-2"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); if (first) onPick(first.id); } }} placeholder="Search…" className="pl-9" aria-label={`Search ${title.toLowerCase()}`} /></div></div>
        <ul role="listbox" aria-label={title} className="flex-1 overflow-y-auto px-2 pb-3">
          {matches.map((item) => (
            <li key={item.id} role="option" aria-selected="false" aria-disabled={item.disabled || undefined}>
              <button type="button" disabled={item.disabled} onClick={() => onPick(item.id)} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50">
                {item.image ? <span className="size-10 shrink-0 rounded-md bg-secondary bg-cover bg-center" style={{ backgroundImage: `url(${JSON.stringify(item.image)})` }} aria-hidden /> : null}
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{item.title}</span>{item.subtitle ? <span className="block truncate text-xs text-muted-foreground">{item.subtitle}</span> : null}</span>
                {item.meta ? <span className="shrink-0 text-xs font-semibold">{item.meta}</span> : null}
              </button>
            </li>
          ))}
          {!matches.length ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">{items.length ? "Nothing matches your search." : emptyText}</li> : null}
        </ul>
        {footer ? <footer className="border-t p-3">{footer}</footer> : null}
      </section>
    </div>
  );
}

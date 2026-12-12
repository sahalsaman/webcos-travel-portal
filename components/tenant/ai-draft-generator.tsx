"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/button";
import { Card, CardContent } from "@/components/card";
import { Label } from "@/components/label";
import { Textarea } from "@/components/textarea";

type Season = { name: string; startDate?: string; endDate?: string; price: number; offerPrice?: number; childPrice?: number; extraBedPrice?: number };
type HotelDraft = { name: string; city?: string; country?: string; description?: string; rooms?: Array<{ name?: string; category: string; capacity: number; freeChildren?: number; seasonalPrices?: Season[] }>; additianalInclude?: Array<{ name: string; price: number }> };
type ActivityDraft = { title: string; destination?: string; country?: string; duration?: string; shortDescription?: string; seasonalPrices?: Season[]; freeChildren?: number; freeInfants?: number };

const CONFIG = {
  hotel: { endpoint: "/api/tenant/ai/hotel", storage: "ai-hotel-draft", form: "/inventory/hotels?draft=ai", noun: "hotel", example: "A 4-star family resort in Munnar with tea-garden views: deluxe and suite rooms, breakfast included, 1 child free per room, extra bed available, higher prices in December–January." },
  activity: { endpoint: "/api/tenant/ai/activity", storage: "ai-activity-draft", form: "/inventory/activities?draft=ai", noun: "activity", example: "Tandem paragliding at Solang Valley, Manali: 15-minute flight, pickup from Mall Road, children over 8 at a lower price, peak prices from May to June." },
} as const;

const money = (value?: number) => `₹${Math.round(Number(value) || 0).toLocaleString("en-IN")}`;
const seasonText = (season: Season) => `${season.name}${season.startDate ? ` (${season.startDate.slice(5)} → ${season.endDate?.slice(5)})` : ""}: ${money(season.offerPrice || season.price)}`;

/** AI drafts a hotel or an activity; "Open in form" fills the normal form for review — nothing is saved here. */
export function AiDraftGenerator({ kind }: { kind: "hotel" | "activity" }) {
  const config = CONFIG[kind];
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [draft, setDraft] = useState<HotelDraft | ActivityDraft | null>(null);

  async function generate() {
    if (prompt.trim().length < 3) return;
    setGenerating(true);
    try {
      const response = await fetch(config.endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: prompt.trim() }) });
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.success) throw new Error(body.message || `AI could not create the ${config.noun}`);
      setDraft(body.data);
      toast.success(`${kind === "hotel" ? "Hotel" : "Activity"} draft ready. Review it, then open it in the form.`);
    } catch (error) { toast.error(error instanceof Error ? error.message : "AI request failed"); }
    finally { setGenerating(false); }
  }
  function openInForm() {
    if (!draft) return;
    sessionStorage.setItem(config.storage, JSON.stringify(draft));
    router.push(config.form);
  }

  const hotel = kind === "hotel" ? draft as HotelDraft | null : null;
  const activity = kind === "activity" ? draft as ActivityDraft | null : null;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Card className="border-primary/15"><CardContent className="p-6">
        <Label htmlFor={`ai-${kind}-prompt`} className="mb-2 block font-semibold">Describe the {config.noun} you want to create</Label>
        <Textarea id={`ai-${kind}-prompt`} rows={6} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder={`Example: ${config.example}`} />
        <p className="mt-2 text-xs text-muted-foreground">{kind === "hotel" ? "Mention the place, star level, room types, meal plan, child and extra-bed rules and seasons." : "Mention the place, duration, what's included, child/infant rules and seasons."} AI prices are estimates — check them before saving.</p>
        <Button className="mt-4" size="lg" type="button" disabled={generating || prompt.trim().length < 3} onClick={() => void generate()}>{generating ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}{generating ? "Generating…" : `Generate ${config.noun}`}</Button>
      </CardContent></Card>

      {draft ? <Card><CardContent className="space-y-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div><p className="text-sm font-semibold text-primary">Review step</p><h2 className="mt-1 text-xl font-bold">{hotel?.name || activity?.title}</h2><p className="text-sm text-muted-foreground">{[hotel?.city || activity?.destination, hotel?.country || activity?.country, activity?.duration].filter(Boolean).join(" · ")}</p></div>
          <Button type="button" onClick={openInForm}>Open in {config.noun} form <ArrowRight className="size-4" /></Button>
        </div>
        {hotel?.description || activity?.shortDescription ? <p className="text-sm text-muted-foreground">{hotel?.description || activity?.shortDescription}</p> : null}
        {hotel ? <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[560px] text-sm"><thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr><th className="p-3">Room</th><th className="p-3">Sleeps</th><th className="p-3">Free children</th><th className="p-3">Seasons (per room / night)</th></tr></thead><tbody>{(hotel.rooms ?? []).map((room, index) => <tr key={index} className="border-t"><td className="p-3 font-medium">{room.name || room.category}</td><td className="p-3">{room.capacity}</td><td className="p-3">{room.freeChildren ?? 0}</td><td className="p-3">{(room.seasonalPrices ?? []).map(seasonText).join(" · ")}{room.seasonalPrices?.[0]?.extraBedPrice ? ` · extra bed ${money(room.seasonalPrices[0].extraBedPrice)}` : ""}</td></tr>)}</tbody></table></div> : null}
        {hotel?.additianalInclude?.length ? <p className="text-sm"><b>Add-ons:</b> {hotel.additianalInclude.map((addon) => `${addon.name} (${money(addon.price)})`).join(", ")}</p> : null}
        {activity ? <ul className="space-y-1 text-sm">{(activity.seasonalPrices ?? []).map((season, index) => <li key={index}>{seasonText(season)} per adult{season.childPrice ? `, child ${money(season.childPrice)}` : ""}</li>)}<li className="text-muted-foreground">Children free: {activity.freeChildren && activity.freeChildren >= 99 ? "all" : activity.freeChildren ?? 0} · Infants free: {activity.freeInfants && activity.freeInfants >= 99 ? "all" : activity.freeInfants ?? 0}</li></ul> : null}
        <p className="text-xs text-muted-foreground">Opening the form saves nothing. You can change every field{kind === "hotel" ? ", choose the supplier and add photos" : " and add photos"}, then save.</p>
      </CardContent></Card> : null}
    </div>
  );
}

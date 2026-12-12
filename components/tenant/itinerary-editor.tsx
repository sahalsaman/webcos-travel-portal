"use client";

import { useState } from "react";
import { Binoculars, BusFront, ChevronDown, Clock3, Hotel, Plus, Sparkles, Trash2, Utensils } from "lucide-react";
import { Button } from "@/components/button";
import { CloudinaryImageGallery } from "@/components/cloudinary-image-urls-field";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Select } from "@/components/select";
import { Textarea } from "@/components/textarea";
import type { ActivityDTO, InventoryAssetDTO, ItineraryHighlight, ItineraryItem } from "@/types";
import { PickerDialog } from "@/components/tenant/picker-dialog";

export function emptyItineraryDay(day: number): ItineraryItem {
  return { day, title: "", description: "", specials: [], highlights: [], schedule: [], transports: [], hotels: [], meals: [], sightseeing: [], activity: [] };
}

export function normalizeItineraryDay(item: ItineraryItem, index: number): ItineraryItem {
  return {
    ...item,
    day: index + 1,
    specials: item.specials ?? [],
    highlights: item.highlights ?? [],
    schedule: item.schedule ?? [],
    transports: item.transports ?? [],
    hotels: item.hotels ?? [],
    meals: item.meals ?? [],
    sightseeing: item.sightseeing ?? [],
    activity: item.activity ?? [],
  };
}

export function ItineraryEditor({ value, onChange, hotels = [], vehicles = [], activities = [], country = "" }: { value: ItineraryItem[]; onChange: (items: ItineraryItem[]) => void; hotels?: InventoryAssetDTO[]; vehicles?: InventoryAssetDTO[]; activities?: ActivityDTO[]; country?: string }) {
  const [openDays, setOpenDays] = useState<Set<number>>(() => new Set([0]));
  // Which "Select …" popup is open: kind, day, and the option it replaces (absent = add a new one).
  const [picker, setPicker] = useState<{ kind: "hotel" | "transport" | "activity"; day: number; index?: number } | null>(null);
  const updateDay = (index: number, update: Partial<ItineraryItem>) => onChange(value.map((day, dayIndex) => dayIndex === index ? { ...day, ...update } : day));
  const removeDay = (index: number) => {
    onChange(value.filter((_, dayIndex) => dayIndex !== index).map(normalizeItineraryDay));
    setOpenDays((current) => new Set([...current].flatMap((dayIndex) => dayIndex === index ? [] : [dayIndex > index ? dayIndex - 1 : dayIndex])));
  };
  const addDay = () => {
    const nextIndex = value.length;
    onChange([...value, emptyItineraryDay(nextIndex + 1)]);
    setOpenDays((current) => new Set([...current, nextIndex]));
  };
  const toggleDay = (index: number) => setOpenDays((current) => {
    const next = new Set(current);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    return next;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><Label className="text-base">Detailed itinerary</Label><p className="mt-1 text-xs text-muted-foreground">Add everything included on each day.</p></div>
        <Button type="button" variant="outline" size="sm" onClick={addDay}><Plus /> Add day</Button>
      </div>

      {value.map((day, dayIndex) => (
        <section key={dayIndex} className="overflow-hidden rounded-xl border border-border bg-background">
          <div className="flex items-center gap-3 border-b bg-secondary/50 p-4">
            <button
              type="button"
              onClick={() => toggleDay(dayIndex)}
              aria-expanded={openDays.has(dayIndex)}
              aria-controls={`itinerary-day-${dayIndex}`}
              className="flex shrink-0 items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-bold text-primary-foreground transition hover:bg-primary/90"
            >
              Day {dayIndex + 1}
              <ChevronDown className={`size-4 transition-transform ${openDays.has(dayIndex) ? "rotate-180" : ""}`} />
            </button>
            <Input required value={day.title} onChange={(event) => updateDay(dayIndex, { title: event.target.value })} placeholder="Day title, e.g. Arrival in Zurich" className="bg-card" />
            <Button type="button" variant="ghost" size="icon" disabled={value.length === 1} onClick={() => removeDay(dayIndex)} aria-label={`Remove day ${dayIndex + 1}`}><Trash2 className="text-destructive" /></Button>
          </div>

          <div id={`itinerary-day-${dayIndex}`} hidden={!openDays.has(dayIndex)} className="space-y-5 p-4 sm:p-5">
            <div><Label className="mb-1.5 block">Day overview</Label><Textarea value={day.description} onChange={(event) => updateDay(dayIndex, { description: event.target.value })} placeholder="Short summary of the day" className="min-h-20" /></div>

            <SpecialChips value={day.specials ?? []} onChange={(specials) => updateDay(dayIndex, { specials })} />

            <DayHighlightImages value={day.highlights ?? []} onChange={(highlights) => updateDay(dayIndex, { highlights })} />

            <DayGroup icon={Hotel} title="Hotel options" action="Add temporary hotel" onAdd={() => updateDay(dayIndex, { hotels: [...(day.hotels ?? []), { name: "", description: "", image: "", temporary: true, isDefault: !(day.hotels ?? []).length, extraPrice: 0, priceBasis: "person", roomRate: 0, capacity: 2 }] })} extra={<Button type="button" variant="outline" size="sm" onClick={() => setPicker({ kind: "hotel", day: dayIndex })}><Plus /> Select hotel</Button>}>
              {(day.hotels ?? []).map((hotel, hotelIndex) => {
                const temporary = !referenceId(hotel.hotel_id);
                const inventoryHotel = hotels.find((item) => item._id === referenceId(hotel.hotel_id));
                const rooms = (inventoryHotel?.rooms ?? []).filter((room) => room._id);
                const updateHotel = (next: typeof hotel) => updateDay(dayIndex, { hotels: day.hotels?.map((item, index) => index === hotelIndex ? next : item) });
                const isDefault = (day.hotels ?? []).some((item) => item.isDefault) ? Boolean(hotel.isDefault) : hotelIndex === 0;
                const makeDefault = () => updateDay(dayIndex, { hotels: day.hotels?.map((item, index) => ({ ...item, isDefault: index === hotelIndex, ...(index === hotelIndex ? { extraPrice: 0 } : {}) })) });
                return <ItemBox key={hotelIndex} onRemove={() => updateDay(dayIndex, { hotels: day.hotels?.filter((_, index) => index !== hotelIndex) })}>
                  {temporary ? <div className="space-y-3">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Temporary hotel (this package only)</p>
                    <Input required value={hotel.name ?? ""} onChange={(event) => updateHotel({ ...hotel, name: event.target.value, temporary: true })} placeholder="Hotel name" />
                    <Textarea value={hotel.description ?? ""} onChange={(event) => updateHotel({ ...hotel, description: event.target.value, temporary: true })} placeholder="Optional note for the travel team" />
                    <div className="flex flex-wrap items-end gap-3"><div><label className="mb-1 block text-xs text-muted-foreground">Room rate per night (₹)</label><Input type="number" min={0} value={hotel.roomRate ?? 0} onChange={(event) => updateHotel({ ...hotel, roomRate: Math.max(0, Number(event.target.value) || 0) })} className="h-9 w-40" /></div><div><label className="mb-1 block text-xs text-muted-foreground">Sleeps</label><Input type="number" min={1} max={12} value={hotel.capacity ?? 2} onChange={(event) => updateHotel({ ...hotel, capacity: Math.max(1, Number(event.target.value) || 1) })} className="h-9 w-24" /></div><p className="pb-2 text-xs text-muted-foreground">Price of one room for one night, added to the package price per room booked.</p></div>
                  </div> : <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{inventoryHotel?.name ?? "Hotel not found in your inventory"}{inventoryHotel?.city ? <span className="ml-2 text-xs font-normal text-muted-foreground">{inventoryHotel.city}</span> : null}</p><Button type="button" variant="outline" size="sm" onClick={() => setPicker({ kind: "hotel", day: dayIndex, index: hotelIndex })}>Change hotel</Button></div>
                    {rooms.length ? <Select aria-label="Room category" value={referenceId(hotel.room_id) || referenceId(rooms[0]._id)} onChange={(event) => { const room = rooms.find((item) => item._id === event.target.value); updateHotel({ ...hotel, room_id: room?._id ?? null, roomName: room ? room.name || room.category : "", roomRate: roomRateOf(room), capacity: room?.capacity ?? 2 }); }} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{rooms.map((room) => <option key={room._id} value={room._id}>{room.name || room.category} · ₹{roomRateOf(room).toLocaleString("en-IN")} / night</option>)}</Select> : null}
                    <p className="text-xs text-muted-foreground">{rooms.length ? "Charged per room per night at the hotel's season rate for each night. Travellers can pick another room category." : "This hotel has no priced rooms yet — add room rates under Inventory → Hotels."}</p>
                  </div>}
                  {(day.hotels ?? []).length > 1 ? <div className="mt-3 flex flex-wrap items-center gap-3 border-t pt-3">
                    <label className="flex items-center gap-2 text-sm font-medium"><input type="radio" name={`default-hotel-${dayIndex}`} checked={isDefault} onChange={makeDefault} className="size-4 accent-[var(--primary)]" />Default (shown in the package price)</label>
                    <span className="text-xs text-muted-foreground">{isDefault ? "Travellers can switch to the other options; they pay the chosen hotel's room rate instead." : "Travellers pay this hotel's room rate instead of the default's."}</span>
                  </div> : null}
                </ItemBox>;
              })}
            </DayGroup>

            <DayGroup icon={BusFront} title="Transport" action="Add temporary transport" onAdd={() => updateDay(dayIndex, { transports: [...(day.transports ?? []), { vehicle_id: null, title: "", description: "" }] })} extra={<Button type="button" variant="outline" size="sm" onClick={() => setPicker({ kind: "transport", day: dayIndex })}><Plus /> Select transport</Button>}>
              {(day.transports ?? []).map((transport, transportIndex) => {
                const vehicle = vehicles.find((item) => item._id === referenceId(transport.vehicle_id));
                const updateTransport = (next: typeof transport) => updateDay(dayIndex, { transports: day.transports?.map((item, index) => index === transportIndex ? next : item) });
                return <ItemBox key={transportIndex} onRemove={() => updateDay(dayIndex, { transports: day.transports?.filter((_, index) => index !== transportIndex) })}>
                  {referenceId(transport.vehicle_id) ? <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{vehicle?.name ?? "Transport not found in your inventory"}{vehicle?.vehicleType ? <span className="ml-2 text-xs font-normal text-muted-foreground">{vehicle.vehicleType}</span> : null}</p><Button type="button" variant="outline" size="sm" onClick={() => setPicker({ kind: "transport", day: dayIndex, index: transportIndex })}>Change transport</Button></div>
                  : <div className="space-y-3"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Temporary transport (this package only)</p><Input required value={transport.title ?? ""} onChange={(event) => updateTransport({ ...transport, vehicle_id: null, title: event.target.value })} placeholder="e.g. Private Innova Crysta with driver" /><Textarea value={transport.description ?? ""} onChange={(event) => updateTransport({ ...transport, vehicle_id: null, description: event.target.value })} placeholder="Optional details (route, timing, AC…)" className="min-h-16" /></div>}
                </ItemBox>;
              })}
            </DayGroup>

            <div className="rounded-xl border border-border/70 bg-secondary/20 p-4"><div className="mb-3 flex items-center gap-2 font-semibold"><Utensils className="size-4 text-primary" />Meals</div><div className="flex flex-wrap gap-3">{(["breakfast", "lunch", "dinner"] as const).map((meal) => <label key={meal} className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium"><input type="checkbox" checked={(day.meals ?? []).includes(meal)} onChange={() => { const meals = day.meals ?? []; updateDay(dayIndex, { meals: meals.includes(meal) ? meals.filter((item) => item !== meal) : [...meals, meal] }); }} className="size-4 accent-[var(--primary)]" />{meal[0].toUpperCase() + meal.slice(1)}</label>)}</div></div>

            <DayGroup icon={Binoculars} title="Sightseeing" action="Add place" onAdd={() => updateDay(dayIndex, { sightseeing: [...(day.sightseeing ?? []), { name: "", description: "", image: "" }] })}>
              {(day.sightseeing ?? []).map((place, placeIndex) => (
                <ItemBox key={placeIndex} onRemove={() => updateDay(dayIndex, { sightseeing: day.sightseeing?.filter((_, index) => index !== placeIndex) })}>
                  <div className="grid gap-3 sm:grid-cols-2"><Input required value={place.name} onChange={(event) => updateDay(dayIndex, { sightseeing: day.sightseeing?.map((entry, index) => index === placeIndex ? { ...entry, name: event.target.value } : entry) })} placeholder="Place name" /><Input type="url" value={place.image} onChange={(event) => updateDay(dayIndex, { sightseeing: day.sightseeing?.map((entry, index) => index === placeIndex ? { ...entry, image: event.target.value } : entry) })} placeholder="Place photo URL" /></div>
                  <Textarea required value={place.description} onChange={(event) => updateDay(dayIndex, { sightseeing: day.sightseeing?.map((entry, index) => index === placeIndex ? { ...entry, description: event.target.value } : entry) })} placeholder="Short description of this sightseeing place" className="min-h-20" />
                </ItemBox>
              ))}
            </DayGroup>

            <DayGroup icon={Sparkles} title="Activities" action="Add temporary activity" onAdd={() => updateDay(dayIndex, { activity: [...(day.activity ?? []), { name: "", description: "", image: "", price: 0 }] })} extra={<Button type="button" variant="outline" size="sm" onClick={() => setPicker({ kind: "activity", day: dayIndex })}><Plus /> Select activity</Button>}>
              {(day.activity ?? []).map((place, placeIndex) => (
                <ItemBox key={placeIndex} onRemove={() => updateDay(dayIndex, { activity: day.activity?.filter((_, index) => index !== placeIndex) })}>
                  <div className="grid gap-3 sm:grid-cols-2"><Input required value={place.name} onChange={(event) => updateDay(dayIndex, { activity: day.activity?.map((entry, index) => index === placeIndex ? { ...entry, name: event.target.value } : entry) })} placeholder="Activity name" /><Input type="url" value={place.image} onChange={(event) => updateDay(dayIndex, { activity: day.activity?.map((entry, index) => index === placeIndex ? { ...entry, image: event.target.value } : entry) })} placeholder="Activity photo URL" /></div>
                  <div className="flex flex-wrap items-end gap-3"><div><label className="mb-1 block text-xs text-muted-foreground">{place.activity_id ? "Default price per person (₹)" : "Price per person (₹)"}</label><Input type="number" min={0} disabled={Boolean(place.activity_id)} value={place.price ?? 0} onChange={(event) => updateDay(dayIndex, { activity: day.activity?.map((entry, index) => index === placeIndex ? { ...entry, price: Math.max(0, Number(event.target.value) || 0) } : entry) })} className="h-9 w-40" /></div><p className="pb-2 text-xs text-muted-foreground">{place.activity_id ? "Charged at the activity's season price for that day (with its child rules); the price here is for reference." : "Per person (infants free), added to the package price."}</p></div>
                  <Textarea required={!place.activity_id} value={place.description} onChange={(event) => updateDay(dayIndex, { activity: day.activity?.map((entry, index) => index === placeIndex ? { ...entry, description: event.target.value } : entry) })} placeholder="Short description of this activity" className="min-h-20" />
                </ItemBox>
              ))}
            </DayGroup>

            <DayGroup icon={Clock3} title="Time-wise schedule" action="Add time" onAdd={() => updateDay(dayIndex, { schedule: [...(day.schedule ?? []), { time: "", title: "", description: "" }] })}>
              {(day.schedule ?? []).map((item, itemIndex) => (
                <ItemBox key={itemIndex} onRemove={() => updateDay(dayIndex, { schedule: day.schedule?.filter((_, index) => index !== itemIndex) })}>
                  <div className="grid gap-3 sm:grid-cols-[150px_1fr]"><Input type="time" required value={item.time} onChange={(event) => updateDay(dayIndex, { schedule: day.schedule?.map((entry, index) => index === itemIndex ? { ...entry, time: event.target.value } : entry) })} aria-label="Schedule time" /><Input required value={item.title} onChange={(event) => updateDay(dayIndex, { schedule: day.schedule?.map((entry, index) => index === itemIndex ? { ...entry, title: event.target.value } : entry) })} placeholder="Activity, e.g. Meet & greet" /></div>
                  <Textarea value={item.description} onChange={(event) => updateDay(dayIndex, { schedule: day.schedule?.map((entry, index) => index === itemIndex ? { ...entry, description: event.target.value } : entry) })} placeholder="What happens at this time?" className="min-h-16" />
                </ItemBox>
              ))}
            </DayGroup>
          </div>
        </section>
      ))}
      {picker ? (() => {
        const day = value[picker.day];
        if (!day) return null;
        const close = () => setPicker(null);
        const place = <T,>(list: T[] | undefined, item: T) => picker.index === undefined ? [...(list ?? []), item] : (list ?? []).map((entry, index) => index === picker.index ? item : entry);
        if (picker.kind === "hotel") {
          const inCountry = hotels.filter((hotel) => !country || !hotel.country || hotel.country === country);
          return <PickerDialog title="Select hotel" emptyText={`No hotels${country ? ` in ${country}` : ""} yet. Add one under Inventory → Hotels, or add a temporary hotel.`} onClose={close} items={inCountry.map((hotel) => { const rooms = (hotel.rooms ?? []).filter((room) => room._id && roomRateOf(room) > 0); return { id: hotel._id, title: hotel.name, subtitle: [hotel.city, hotel.country].filter(Boolean).join(", ") || undefined, image: hotel.images?.[0] || hotel.image || undefined, meta: rooms.length ? `from ₹${Math.min(...rooms.map(roomRateOf)).toLocaleString("en-IN")} / night` : "no priced rooms" }; })} onPick={(id) => {
            const hotel = hotels.find((item) => item._id === id);
            const room = (hotel?.rooms ?? []).find((item) => item._id && roomRateOf(item) > 0) ?? hotel?.rooms?.find((item) => item._id);
            const current = picker.index === undefined ? undefined : day.hotels?.[picker.index];
            const isDefault = current ? Boolean(current.isDefault) : !(day.hotels ?? []).length;
            updateDay(picker.day, { hotels: place(day.hotels, { hotel_id: id, room_id: room?._id ?? null, roomName: room ? room.name || room.category : "", roomRate: roomRateOf(room), capacity: room?.capacity ?? 2, isDefault, extraPrice: 0, priceBasis: "person" }) });
            close();
          }} />;
        }
        if (picker.kind === "transport") {
          return <PickerDialog title="Select transport" emptyText="No transport in your inventory yet. Add one under Inventory → Transportation, or add a temporary transport." onClose={close} items={vehicles.map((vehicle) => ({ id: vehicle._id, title: vehicle.name, subtitle: vehicle.vehicleType || vehicle.description || undefined, image: vehicle.image || undefined }))} onPick={(id) => { updateDay(picker.day, { transports: place(day.transports, { vehicle_id: id }) }); close(); }} />;
        }
        const inCountry = activities.filter((activity) => activity.status !== "inactive" && (!country || (activity.country || "India") === country));
        return <PickerDialog title="Select activity" emptyText={`No activities${country ? ` in ${country}` : ""} yet. Add one under Inventory → Activities, or add a temporary activity.`} onClose={close} items={inCountry.map((activity) => ({ id: activity._id, title: activity.title, subtitle: [activity.destination, activity.duration].filter(Boolean).join(" · ") || undefined, image: activity.images?.[0], meta: `₹${Number(activity.basePrice || 0).toLocaleString("en-IN")} / person` }))} onPick={(id) => {
          const picked = activities.find((item) => item._id === id);
          if (picked) updateDay(picker.day, { activity: place(day.activity, { activity_id: picked._id, name: picked.title, description: picked.shortDescription || picked.description || "", image: picked.images?.[0] ?? "", price: Number(picked.basePrice) || 0 }) });
          close();
        }} />;
      })() : null}
    </div>
  );
}

function DayHighlightImages({ value, onChange }: { value: ItineraryHighlight[]; onChange: (highlights: ItineraryHighlight[]) => void }) {
  return <section className="rounded-xl border border-border/70 bg-secondary/20 p-4"><CloudinaryImageGallery label="Highlight images" description="Upload the images that show this day’s experience." images={value.map((highlight) => highlight.image).filter(Boolean)} onChange={(images) => onChange(images.map((image) => ({ image })))} /></section>;
}

/** A room's nightly rate (Default season offer/price, else the room price). */
function roomRateOf(room?: { price?: number; seasonalPrices?: Array<{ price?: number; offerPrice?: number }> }) {
  return Math.round(Number(room?.seasonalPrices?.[0]?.offerPrice || room?.seasonalPrices?.[0]?.price || room?.price || 0));
}

function referenceId(value: unknown) {
  if (typeof value === "string") return value;
  return value && typeof value === "object" && "_id" in value && typeof value._id === "string" ? value._id : "";
}

function SpecialChips({ value, onChange }: { value: string[]; onChange: (items: string[]) => void }) {
  const [draft, setDraft] = useState("");
  const add = () => { const item = draft.trim(); if (item && !value.includes(item)) onChange([...value, item]); setDraft(""); };
  return <section className="rounded-xl border border-border/70 bg-secondary/20 p-4"><Label className="mb-1.5 block">What&apos;s special?</Label><div className="flex flex-wrap gap-2">{value.map((item) => <span key={item} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1 text-sm font-semibold text-primary">{item}<button type="button" onClick={() => onChange(value.filter((entry) => entry !== item))} aria-label={`Remove ${item}`} className="ml-1 text-primary/70 hover:text-primary">×</button></span>)}</div><div className="mt-3 flex gap-2"><Input value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); add(); } }} placeholder="e.g. Sunrise viewpoint" /><Button type="button" variant="outline" onClick={add}>Add</Button></div></section>;
}

function DayGroup({ icon: Icon, title, action, onAdd, extra, children }: { icon: typeof BusFront; title: string; action: string; onAdd: () => void; extra?: React.ReactNode; children: React.ReactNode }) {
  return <div className="rounded-xl border border-border/70 bg-secondary/20 p-4"><div className="mb-3 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2 font-semibold"><Icon className="size-4 text-primary" /> {title}</div><div className="flex flex-wrap gap-2"><Button type="button" variant="outline" size="sm" onClick={onAdd}><Plus /> {action}</Button>{extra}</div></div><div className="space-y-3">{children}</div></div>;
}

function ItemBox({ onRemove, children }: { onRemove: () => void; children: React.ReactNode }) {
  return <div className="relative space-y-3 rounded-lg border border-border bg-card p-3 pr-12 shadow-sm">{children}<Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1" onClick={onRemove} aria-label="Remove item"><Trash2 className="size-4 text-destructive" /></Button></div>;
}

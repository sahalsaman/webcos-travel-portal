"use client";

import { useEffect, useState } from "react";
import { Binoculars, BusFront, ChevronDown, Clock3, Hotel, Pencil, Plus, Sparkles, Trash2, Utensils, X } from "lucide-react";
import { Button } from "@/components/button";
import { CloudinaryImageGallery } from "@/components/cloudinary-image-urls-field";
import { Input } from "@/components/input";
import { Label } from "@/components/label";
import { Select } from "@/components/select";
import { Textarea } from "@/components/textarea";
import type { ActivityDTO, ActivityItem, InventoryAssetDTO, ItineraryHighlight, ItineraryHotel, ItineraryItem, ItineraryTransport, SightseeingPlace } from "@/types";
import { PickerDialog } from "@/components/tenant/picker-dialog";
import { toast } from "sonner";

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

/** The itinerary resized to `days` days: new days are empty, extra days at the end are dropped. */
export function resizeItinerary(items: ItineraryItem[], days: number): ItineraryItem[] {
  const count = Math.max(1, Math.floor(days) || 1);
  return Array.from({ length: count }, (_, index) => items[index] ? normalizeItineraryDay(items[index], index) : emptyItineraryDay(index + 1));
}

/** Whether a day has anything to show on the website. */
export function itineraryDayHasContent(day: ItineraryItem) {
  return Boolean(day.title?.trim() || day.description?.trim() || day.specials?.length || day.highlights?.length || day.schedule?.length || day.transports?.length || day.hotels?.length || day.meals?.length || day.sightseeing?.length || day.activity?.length);
}

type FormState =
  | { kind: "hotel"; day: number; index?: number; value: ItineraryHotel; allNights: boolean }
  | { kind: "transport"; day: number; index?: number; value: ItineraryTransport }
  | { kind: "place"; day: number; index?: number; value: SightseeingPlace }
  | { kind: "activity"; day: number; index?: number; value: ActivityItem };

const NEW_HOTEL: ItineraryHotel = { name: "", description: "", image: "", temporary: true, isDefault: false, extraPrice: 0, priceBasis: "person", roomRate: 0, capacity: 2, maxAdults: 0, extraAdultPrice: 0 };

export function ItineraryEditor({ value, onChange, hotels = [], vehicles = [], activities = [], country = "", nights }: { value: ItineraryItem[]; onChange: (items: ItineraryItem[]) => void; hotels?: InventoryAssetDTO[]; vehicles?: InventoryAssetDTO[]; activities?: ActivityDTO[]; country?: string; nights?: number }) {
  const [openDays, setOpenDays] = useState<Set<number>>(() => new Set([0]));
  // Which "Select …" popup is open: kind, day, and the option it replaces (absent = add a new one).
  const [picker, setPicker] = useState<{ kind: "hotel" | "transport" | "activity"; day: number; index?: number } | null>(null);
  const [pickAllNights, setPickAllNights] = useState(false);
  // The add / edit popup of a temporary hotel, temporary transport, sightseeing place or temporary activity.
  const [form, setForm] = useState<FormState | null>(null);
  const nightCount = Math.min(value.length, Math.max(0, nights ?? value.length - 1));
  const updateDay = (index: number, update: Partial<ItineraryItem>) => onChange(value.map((day, dayIndex) => dayIndex === index ? { ...day, ...update } : day));
  const toggleDay = (index: number) => setOpenDays((current) => {
    const next = new Set(current);
    if (next.has(index)) next.delete(index);
    else next.add(index);
    return next;
  });

  /** Puts a hotel option on a day (replacing `index` when editing), or on every night when `allNights`. */
  function placeHotel(dayIndex: number, index: number | undefined, hotel: ItineraryHotel, allNights: boolean) {
    onChange(value.map((day, position) => {
      const list = day.hotels ?? [];
      if (position === dayIndex && index !== undefined) return { ...day, hotels: list.map((item, itemIndex) => itemIndex === index ? { ...hotel, isDefault: item.isDefault } : item) };
      if (position !== dayIndex && !(allNights && position < nightCount)) return day;
      if (list.some((item) => sameHotel(item, hotel))) return day;
      return { ...day, hotels: [...list, { ...hotel, isDefault: !list.length }] };
    }));
  }

  function saveForm() {
    if (!form) return;
    const list = <T,>(items: T[] | undefined, item: T) => form.index === undefined ? [...(items ?? []), item] : (items ?? []).map((entry, index) => index === form.index ? item : entry);
    const day = value[form.day];
    if (form.kind === "hotel") {
      if (!form.value.name?.trim()) return alertField("Enter the hotel name.");
      placeHotel(form.day, form.index, { ...form.value, name: form.value.name.trim(), temporary: true }, form.allNights);
    } else if (form.kind === "transport") {
      if (!form.value.title?.trim()) return alertField("Enter the transport name.");
      updateDay(form.day, { transports: list(day.transports, { vehicle_id: null, title: form.value.title.trim(), description: form.value.description ?? "" }) });
    } else if (form.kind === "place") {
      if (!form.value.name.trim()) return alertField("Enter the place name.");
      updateDay(form.day, { sightseeing: list(day.sightseeing, { ...form.value, name: form.value.name.trim() }) });
    } else {
      if (!form.value.name.trim()) return alertField("Enter the activity name.");
      updateDay(form.day, { activity: list(day.activity, { ...form.value, name: form.value.name.trim() }) });
    }
    setForm(null);
  }

  return (
    <div className="space-y-5">
      <div><Label className="text-base">Detailed itinerary</Label><p className="mt-1 text-xs text-muted-foreground">One section per day of the package (change the number of days under Duration). Days left empty are not shown on the website.</p></div>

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
            <Input value={day.title} onChange={(event) => updateDay(dayIndex, { title: event.target.value })} placeholder="Day title, e.g. Arrival in Zurich" className="bg-card" />
            {!itineraryDayHasContent(day) ? <span className="hidden shrink-0 text-xs text-muted-foreground sm:block">Not shown on website</span> : null}
          </div>

          <div id={`itinerary-day-${dayIndex}`} hidden={!openDays.has(dayIndex)} className="space-y-5 p-4 sm:p-5">
            <div><Label className="mb-1.5 block">Day overview</Label><Textarea value={day.description} onChange={(event) => updateDay(dayIndex, { description: event.target.value })} placeholder="Short summary of the day" className="min-h-20" /></div>

            <SpecialChips value={day.specials ?? []} onChange={(specials) => updateDay(dayIndex, { specials })} />

            <DayHighlightImages value={day.highlights ?? []} onChange={(highlights) => updateDay(dayIndex, { highlights })} />

            <DayGroup icon={Hotel} title="Hotel options" action="Add temporary hotel" onAdd={() => setForm({ kind: "hotel", day: dayIndex, value: { ...NEW_HOTEL }, allNights: false })} extra={<Button type="button" variant="outline" size="sm" onClick={() => { setPickAllNights(false); setPicker({ kind: "hotel", day: dayIndex }); }}><Plus /> Select hotel</Button>}>
              {(day.hotels ?? []).map((hotel, hotelIndex) => {
                const temporary = !referenceId(hotel.hotel_id);
                const inventoryHotel = hotels.find((item) => item._id === referenceId(hotel.hotel_id));
                const rooms = (inventoryHotel?.rooms ?? []).filter((room) => room._id);
                const updateHotel = (next: typeof hotel) => updateDay(dayIndex, { hotels: day.hotels?.map((item, index) => index === hotelIndex ? next : item) });
                const isDefault = (day.hotels ?? []).some((item) => item.isDefault) ? Boolean(hotel.isDefault) : hotelIndex === 0;
                const makeDefault = () => updateDay(dayIndex, { hotels: day.hotels?.map((item, index) => ({ ...item, isDefault: index === hotelIndex, ...(index === hotelIndex ? { extraPrice: 0 } : {}) })) });
                return <ItemBox key={hotelIndex} onRemove={() => updateDay(dayIndex, { hotels: day.hotels?.filter((_, index) => index !== hotelIndex) })}>
                  {temporary ? <Summary title={hotel.name || "Temporary hotel"} badge="Temporary" lines={[`₹${Number(hotel.roomRate || 0).toLocaleString("en-IN")} / room / night · sleeps ${hotel.capacity ?? 2}`, Number(hotel.maxAdults) > Number(hotel.capacity ?? 2) ? `Up to ${hotel.maxAdults} guests · extra adult ₹${Number(hotel.extraAdultPrice || 0).toLocaleString("en-IN")} / night` : "", hotel.description ?? ""]} onEdit={() => setForm({ kind: "hotel", day: dayIndex, index: hotelIndex, value: { ...NEW_HOTEL, ...hotel }, allNights: false })} />
                    : <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{inventoryHotel?.name ?? "Hotel not found in your inventory"}{inventoryHotel?.city ? <span className="ml-2 text-xs font-normal text-muted-foreground">{inventoryHotel.city}</span> : null}</p><Button type="button" variant="outline" size="sm" onClick={() => { setPickAllNights(false); setPicker({ kind: "hotel", day: dayIndex, index: hotelIndex }); }}>Change hotel</Button></div>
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

            <DayGroup icon={BusFront} title="Transport" action="Add temporary transport" onAdd={() => setForm({ kind: "transport", day: dayIndex, value: { vehicle_id: null, title: "", description: "" } })} extra={<Button type="button" variant="outline" size="sm" onClick={() => setPicker({ kind: "transport", day: dayIndex })}><Plus /> Select transport</Button>}>
              {(day.transports ?? []).map((transport, transportIndex) => {
                const vehicle = vehicles.find((item) => item._id === referenceId(transport.vehicle_id));
                return <ItemBox key={transportIndex} onRemove={() => updateDay(dayIndex, { transports: day.transports?.filter((_, index) => index !== transportIndex) })}>
                  {referenceId(transport.vehicle_id) ? <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold">{vehicle?.name ?? "Transport not found in your inventory"}{vehicle?.vehicleType ? <span className="ml-2 text-xs font-normal text-muted-foreground">{vehicle.vehicleType}</span> : null}</p><Button type="button" variant="outline" size="sm" onClick={() => setPicker({ kind: "transport", day: dayIndex, index: transportIndex })}>Change transport</Button></div>
                    : <Summary title={transport.title || "Temporary transport"} badge="Temporary" lines={[transport.description ?? ""]} onEdit={() => setForm({ kind: "transport", day: dayIndex, index: transportIndex, value: { ...transport } })} />}
                </ItemBox>;
              })}
            </DayGroup>

            <div className="rounded-xl border border-border/70 bg-secondary/20 p-4"><div className="mb-3 flex items-center gap-2 font-semibold"><Utensils className="size-4 text-primary" />Meals</div><div className="flex flex-wrap gap-3">{(["breakfast", "lunch", "dinner"] as const).map((meal) => <label key={meal} className="flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm font-medium"><input type="checkbox" checked={(day.meals ?? []).includes(meal)} onChange={() => { const meals = day.meals ?? []; updateDay(dayIndex, { meals: meals.includes(meal) ? meals.filter((item) => item !== meal) : [...meals, meal] }); }} className="size-4 accent-[var(--primary)]" />{meal[0].toUpperCase() + meal.slice(1)}</label>)}</div></div>

            <DayGroup icon={Binoculars} title="Sightseeing" action="Add place" onAdd={() => setForm({ kind: "place", day: dayIndex, value: { name: "", description: "", image: "" } })}>
              {(day.sightseeing ?? []).map((place, placeIndex) => (
                <ItemBox key={placeIndex} onRemove={() => updateDay(dayIndex, { sightseeing: day.sightseeing?.filter((_, index) => index !== placeIndex) })}>
                  <Summary title={place.name || "Place"} image={place.image} lines={[place.description]} onEdit={() => setForm({ kind: "place", day: dayIndex, index: placeIndex, value: { ...place } })} />
                </ItemBox>
              ))}
            </DayGroup>

            <DayGroup icon={Sparkles} title="Activities" action="Add temporary activity" onAdd={() => setForm({ kind: "activity", day: dayIndex, value: { name: "", description: "", image: "", price: 0 } })} extra={<Button type="button" variant="outline" size="sm" onClick={() => setPicker({ kind: "activity", day: dayIndex })}><Plus /> Select activity</Button>}>
              {(day.activity ?? []).map((place, placeIndex) => (
                <ItemBox key={placeIndex} onRemove={() => updateDay(dayIndex, { activity: day.activity?.filter((_, index) => index !== placeIndex) })}>
                  {place.activity_id
                    ? <Summary title={place.name} image={place.image} badge="Inventory" lines={["Charged at the activity's season price for that day (with its child rules).", place.description]} />
                    : <Summary title={place.name || "Temporary activity"} image={place.image} badge="Temporary" lines={[`₹${Number(place.price || 0).toLocaleString("en-IN")} per person (infants free)`, place.description]} onEdit={() => setForm({ kind: "activity", day: dayIndex, index: placeIndex, value: { ...place } })} />}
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

      {form ? <FormDialog title={formTitle(form)} onClose={() => setForm(null)} onSave={saveForm}>
        {form.kind === "hotel" ? <HotelFields value={form.value} onChange={(next) => setForm({ ...form, value: next })} /> : null}
        {form.kind === "hotel" && form.index === undefined && nightCount > 1 ? <AllNights checked={form.allNights} nights={nightCount} onChange={(allNights) => setForm({ ...form, allNights })} /> : null}
        {form.kind === "transport" ? <div className="space-y-3"><Field label="Transport name *"><Input autoFocus value={form.value.title ?? ""} onChange={(event) => setForm({ ...form, value: { ...form.value, title: event.target.value } })} placeholder="e.g. Private Innova Crysta with driver" /></Field><Field label="Details"><Textarea value={form.value.description ?? ""} onChange={(event) => setForm({ ...form, value: { ...form.value, description: event.target.value } })} placeholder="Optional details (route, timing, AC…)" className="min-h-20" /></Field></div> : null}
        {form.kind === "place" ? <PlaceFields value={form.value} onChange={(next) => setForm({ ...form, value: next })} kind="place" /> : null}
        {form.kind === "activity" ? <PlaceFields value={form.value} onChange={(next) => setForm({ ...form, value: next })} kind="activity" /> : null}
      </FormDialog> : null}

      {picker ? (() => {
        const day = value[picker.day];
        if (!day) return null;
        const close = () => setPicker(null);
        const place = <T,>(list: T[] | undefined, item: T) => picker.index === undefined ? [...(list ?? []), item] : (list ?? []).map((entry, index) => index === picker.index ? item : entry);
        if (picker.kind === "hotel") {
          const inCountry = hotels.filter((hotel) => !country || !hotel.country || hotel.country === country);
          return <PickerDialog title="Select hotel" emptyText={`No hotels${country ? ` in ${country}` : ""} yet. Add one under Inventory → Hotels, or add a temporary hotel.`} onClose={close}
            footer={picker.index === undefined && nightCount > 1 ? <AllNights checked={pickAllNights} nights={nightCount} onChange={setPickAllNights} /> : undefined}
            items={inCountry.map((hotel) => { const rooms = (hotel.rooms ?? []).filter((room) => room._id && roomRateOf(room) > 0); return { id: hotel._id, title: hotel.name, subtitle: [hotel.city, hotel.country].filter(Boolean).join(", ") || undefined, image: hotel.images?.[0] || hotel.image || undefined, meta: rooms.length ? `from ₹${Math.min(...rooms.map(roomRateOf)).toLocaleString("en-IN")} / night` : "no priced rooms" }; })} onPick={(id) => {
              const hotel = hotels.find((item) => item._id === id);
              const room = (hotel?.rooms ?? []).find((item) => item._id && roomRateOf(item) > 0) ?? hotel?.rooms?.find((item) => item._id);
              placeHotel(picker.day, picker.index, { hotel_id: id, room_id: room?._id ?? null, roomName: room ? room.name || room.category : "", roomRate: roomRateOf(room), capacity: room?.capacity ?? 2, isDefault: false, extraPrice: 0, priceBasis: "person" }, pickAllNights && picker.index === undefined);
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

function formTitle(form: FormState) {
  const verb = form.index === undefined ? "Add" : "Edit";
  return { hotel: `${verb} temporary hotel`, transport: `${verb} temporary transport`, place: `${verb} sightseeing place`, activity: `${verb} temporary activity` }[form.kind] + ` · Day ${form.day + 1}`;
}

function alertField(message: string) {
  toast.error(message);
}

function sameHotel(a: ItineraryHotel, b: ItineraryHotel) {
  const id = referenceId(a.hotel_id);
  return id ? id === referenceId(b.hotel_id) : !referenceId(b.hotel_id) && (a.name ?? "").trim().toLowerCase() === (b.name ?? "").trim().toLowerCase();
}

/** Add / edit popup with Save and Cancel (Esc closes). */
export function FormDialog({ title, onClose, onSave, saveLabel = "Save", children }: { title: string; onClose: () => void; onSave: () => void; saveLabel?: string; children: React.ReactNode }) {
  useEffect(() => { const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, [onClose]);
  return <div className="fixed inset-0 z-[100] grid place-items-center p-4">
    <button type="button" className="absolute inset-0 bg-black/45" aria-label="Close" onClick={onClose} />
    <section role="dialog" aria-modal="true" aria-label={title} className="relative z-10 flex max-h-[90vh] w-full max-w-xl flex-col rounded-2xl border bg-background shadow-2xl">
      <header className="flex items-center justify-between gap-3 border-b p-4"><h3 className="font-bold">{title}</h3><Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={onClose}><X className="size-4" /></Button></header>
      <div className="flex-1 space-y-4 overflow-y-auto p-4" onKeyDown={(event) => { if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") { event.preventDefault(); onSave(); } }}>{children}</div>
      <footer className="flex justify-end gap-2 border-t p-4"><Button type="button" variant="outline" onClick={onClose}>Cancel</Button><Button type="button" onClick={onSave}>{saveLabel}</Button></footer>
    </section>
  </div>;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}{hint ? <span className="mt-1 block text-xs text-muted-foreground">{hint}</span> : null}</label>;
}

function AllNights({ checked, nights, onChange }: { checked: boolean; nights: number; onChange: (checked: boolean) => void }) {
  return <label className="flex items-start gap-2 rounded-lg border bg-secondary/30 p-3 text-sm"><input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-0.5 size-4 accent-[var(--primary)]" /><span><b>Add this hotel to all {nights} nights</b><span className="block text-xs text-muted-foreground">Days 1–{nights}. It becomes the default on days that have no hotel yet, and an option on the others.</span></span></label>;
}

function HotelFields({ value, onChange }: { value: ItineraryHotel; onChange: (value: ItineraryHotel) => void }) {
  const capacity = Math.max(1, Number(value.capacity) || 2);
  const maxAdults = Math.max(capacity, Number(value.maxAdults) || 0);
  return <div className="space-y-3">
    <Field label="Hotel name *"><Input autoFocus value={value.name ?? ""} onChange={(event) => onChange({ ...value, name: event.target.value })} placeholder="e.g. Snow Valley Resort" /></Field>
    <Field label="Note"><Textarea value={value.description ?? ""} onChange={(event) => onChange({ ...value, description: event.target.value })} placeholder="Optional note (room type, location…)" className="min-h-16" /></Field>
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Room rate per night (₹)" hint="Price of one room for one night."><Input type="number" min={0} value={value.roomRate ?? 0} onChange={(event) => onChange({ ...value, roomRate: Math.max(0, Number(event.target.value) || 0) })} /></Field>
      <Field label="Sleeps (included in rate)" hint="People per room at the room rate."><Input type="number" min={1} max={12} value={capacity} onChange={(event) => { const next = Math.max(1, Math.min(12, Number(event.target.value) || 1)); onChange({ ...value, capacity: next, maxAdults: Math.max(next, Number(value.maxAdults) || 0) }); }} /></Field>
      <Field label="Maximum occupancy per room" hint="Most guests per room (adults + children). Adults above “Sleeps” pay the extra adult charge."><Select value={String(maxAdults)} onChange={(event) => onChange({ ...value, maxAdults: Number(event.target.value) })} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">{Array.from({ length: 12 - capacity + 1 }, (_, index) => capacity + index).map((count) => <option key={count} value={count}>{count} guest{count === 1 ? "" : "s"}</option>)}</Select></Field>
      <Field label="Extra adult charge / night (₹)" hint="Per extra adult per night."><Input type="number" min={0} disabled={maxAdults <= capacity} value={value.extraAdultPrice ?? 0} onChange={(event) => onChange({ ...value, extraAdultPrice: Math.max(0, Number(event.target.value) || 0) })} /></Field>
    </div>
  </div>;
}

function PlaceFields<T extends SightseeingPlace & { price?: number }>({ value, onChange, kind }: { value: T; onChange: (value: T) => void; kind: "place" | "activity" }) {
  return <div className="space-y-3">
    <Field label={kind === "place" ? "Place name *" : "Activity name *"}><Input autoFocus value={value.name} onChange={(event) => onChange({ ...value, name: event.target.value })} placeholder={kind === "place" ? "e.g. Hadimba Temple" : "e.g. Paragliding at Solang"} /></Field>
    <Field label="Description"><Textarea value={value.description} onChange={(event) => onChange({ ...value, description: event.target.value })} placeholder={kind === "place" ? "Short description of this place" : "Short description of this activity"} className="min-h-20" /></Field>
    {kind === "activity" ? <Field label="Price per person (₹)" hint="Added to the package price per traveller (infants free)."><Input type="number" min={0} value={value.price ?? 0} onChange={(event) => onChange({ ...value, price: Math.max(0, Number(event.target.value) || 0) })} /></Field> : null}
    <CloudinaryImageGallery label="Photo" description="Upload or choose one photo." images={value.image ? [value.image] : []} onChange={(images) => onChange({ ...value, image: images[0] ?? "" })} multiple={false} />
    <Field label="…or photo URL"><Input type="url" value={value.image} onChange={(event) => onChange({ ...value, image: event.target.value })} placeholder="https://…" /></Field>
  </div>;
}

function Summary({ title, image, badge, lines, onEdit }: { title: string; image?: string; badge?: string; lines: string[]; onEdit?: () => void }) {
  const shown = lines.filter(Boolean);
  return <div className="flex items-start gap-3">
    {image ? <span className="size-14 shrink-0 rounded-md bg-secondary bg-cover bg-center" style={{ backgroundImage: `url(${JSON.stringify(image)})` }} aria-hidden /> : null}
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-2 font-semibold">{title}{badge ? <span className="rounded-full bg-secondary px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{badge}</span> : null}</p>
      {shown.map((line, index) => <p key={index} className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{line}</p>)}
    </div>
    {onEdit ? <Button type="button" variant="outline" size="sm" onClick={onEdit}><Pencil className="size-3.5" /> Edit</Button> : null}
  </div>;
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

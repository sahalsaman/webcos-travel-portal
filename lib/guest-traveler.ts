import { getBusiness } from "@/lib/business";
import { normalisePhone } from "@/lib/phone-otp";
import { tenantModel } from "@/lib/tenant-db";
import FlightBooking from "@/models/FlightBooking";
import User from "@/models/User";

type Json = Record<string, unknown>;

/** Name given to accounts created without one (phone OTP sign-up, guest checkout). */
export const PENDING_TRAVELER_NAME = "Pending traveler";
const PLACEHOLDER_EMAIL = /@phone\.voibee\.local$/i;

export const isPlaceholderEmail = (email?: string | null) => !email || PLACEHOLDER_EMAIL.test(email);
const placeholderEmail = (phone: string) => `${phone.slice(1)}@phone.voibee.local`;

/** E.164 phone from a Benzy ContactInfo (MobileCountryCode + Mobile). */
export function contactPhone(contact: Json | undefined) {
  const mobile = String(contact?.Mobile ?? "").replace(/\D/g, "");
  if (!mobile) return "";
  const code = String(contact?.MobileCountryCode ?? "").replace(/\D/g, "") || "91";
  try { return normalisePhone(mobile.length > 10 && mobile.startsWith(code) ? mobile : `${code}${mobile}`); } catch { return ""; }
}

/**
 * After a guest (signed-out) checkout, make sure a traveller account exists for
 * the booking's contact mobile, so the customer can sign in with phone OTP and
 * find the booking (bookings are matched to travellers by contact mobile).
 *
 * - An existing traveller with that phone is reused as is.
 * - The contact email is used only when no account has it (emails are unique);
 *   otherwise a phone placeholder email is used. An existing email account is
 *   never given this phone, because the phone was typed by an unverified guest.
 * - The name stays "Pending traveler": on first sign-in the website asks for it.
 */
export async function ensureGuestTraveler(contact: Json | undefined) {
  const phone = contactPhone(contact);
  if (!phone) return { created: false as const };
  const business = await getBusiness();
  const Users = await tenantModel(User);
  const legacyIndianPhone = phone.startsWith("+91") ? phone.slice(3) : "";
  const existing = await Users.findOne({ phone: { $in: [phone, legacyIndianPhone].filter(Boolean) }, role: "tenant_traveler" }).select("_id").lean();
  if (existing) return { created: false as const };

  const email = String(contact?.Email ?? "").trim().toLowerCase();
  const usable = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && !(await Users.exists({ email }));
  const create = (address: string) => Users.create({ name: PENDING_TRAVELER_NAME, email: address, phone, countryCode: `+${String(contact?.MobileCountryCode ?? "91").replace(/\D/g, "") || "91"}`, role: "tenant_traveler", businessId: business._id });
  try {
    await create(usable ? email : placeholderEmail(phone));
  } catch (error) {
    // Unique email race (or an account in another agency): fall back to the placeholder.
    if ((error as { code?: number }).code !== 11000 || !usable) throw error;
    await create(placeholderEmail(phone));
  }
  return { created: true as const };
}

/**
 * Whether the signed-in traveller still needs to give a name/email (accounts
 * created by phone OTP sign-up or guest checkout), with a suggestion taken
 * from the contact details of their most recent flight booking.
 */
export async function travelerProfileStatus(userId: string) {
  const me = await (await tenantModel(User)).findById(userId).select("name email phone").lean<{ name?: string; email?: string; phone?: string }>();
  if (!me) return null;
  const needsName = !me.name || me.name === PENDING_TRAVELER_NAME;
  const needsEmail = isPlaceholderEmail(me.email);
  let suggestion = { name: "", email: "" };
  if ((needsName || needsEmail) && me.phone) {
    const digits = me.phone.replace(/\D/g, "");
    const local = digits.length > 10 ? digits.slice(-10) : digits;
    const latest = await (await tenantModel(FlightBooking)).findOne({ "contactInfo.Mobile": { $in: [local, digits] } }).sort({ createdAt: -1 }).select("contactInfo").lean<{ contactInfo?: Json }>();
    const contact = latest?.contactInfo;
    if (contact) suggestion = { name: [contact.FName, contact.LName].map((part) => String(part ?? "").trim()).filter(Boolean).join(" "), email: String(contact.Email ?? "").trim().toLowerCase() };
  }
  return {
    needsProfile: needsName || needsEmail,
    name: needsName ? suggestion.name : String(me.name),
    email: needsEmail ? suggestion.email : String(me.email),
    phone: me.phone ?? "",
  };
}

export async function updateTravelerProfile(userId: string, input: { name: string; email: string }) {
  const Users = await tenantModel(User);
  const email = input.email.trim().toLowerCase();
  const taken = await Users.exists({ email, _id: { $ne: userId } });
  if (taken) throw new Error("This email is already used by another account");
  try {
    await Users.updateOne({ _id: userId }, { $set: { name: input.name.trim(), email } });
  } catch (error) {
    if ((error as { code?: number }).code === 11000) throw new Error("This email is already used by another account");
    throw error;
  }
}

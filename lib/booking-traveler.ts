import { tenantModel } from "@/lib/tenant-db";
import User from "@/models/User";

type Contact = { name: string; email: string; phone: string };

/**
 * The traveller account a new booking belongs to. A booking never rewrites an
 * existing account: the contact may be someone else (booking for a friend),
 * and the phone is the account's OTP login, so overwriting it would lock the
 * owner out, or hand the account to whoever typed its email. Only the empty
 * name/phone of a signed-in traveller are filled; a new email creates an account.
 */
export async function bookingTravelerId(user: { id: string; role?: string } | null | undefined, contact: Contact, businessId: unknown) {
  const Users = await tenantModel(User);
  if (user?.role === "tenant_traveler") {
    const account = await Users.findById(user.id).select("name phone").lean<{ name?: string; phone?: string } | null>();
    const fill: Record<string, string> = {};
    if (!account?.name?.trim() || account.name === "Pending traveler") fill.name = contact.name;
    if (!account?.phone?.trim()) fill.phone = contact.phone;
    if (Object.keys(fill).length) await Users.updateOne({ _id: user.id }, { $set: fill });
    return user.id;
  }
  const traveler = await Users.findOneAndUpdate(
    { email: contact.email.toLowerCase() },
    { $setOnInsert: { email: contact.email.toLowerCase(), role: "tenant_traveler", businessId, name: contact.name, phone: contact.phone } },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );
  return String(traveler._id);
}

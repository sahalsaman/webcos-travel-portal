import { tenantModel } from "@/lib/tenant-db";
import { connectDB } from "@/lib/db";
import { currentUser } from "@/lib/api";
import { serialize } from "@/lib/utils";
import "@/models";
import Booking from "@/models/Booking";
import { packageFlightSummary } from "@/lib/package-flight";
import type { ItineraryItem } from "@/types";

export interface BookingConfirmation {
  _id: string;
  bookingNumber: string;
  travelerDetails: {
    name: string;
    email: string;
    phone: string;
    travellers: number;
    departureCity?: string;
    adults?: number;
    childrenWithBed?: number;
    childrenWithoutBed?: number;
    infants?: number;
    notes?: string;
  };
  seats: number;
  travelStartDate: string;
  travelEndDate: string;
  sellingPrice: number;
  /** Package price incl. hotel upgrades, add-ons, visa/permit fees and activities. */
  totalAmount: number;
  /** Flights paid in the same payment; not part of totalAmount. */
  flightAmount?: number;
  extrasAmount?: number;
  packageAmount?: number;
  rooms?: number;
  activityCharges?: Array<{ id: string; day: number; name: string; amount: number; included?: boolean }>;
  stayAmount?: number;
  stayNights?: Array<{ day: number; name: string; roomName: string; rooms: number; rate: number; amount: number; extras: Array<{ label: string; quantity: number; unitPrice: number; amount: number }> }>;
  priceLines?: Array<{ type: string; label: string; count: number; free: number; unitPrice: number; amount: number }>;
  visaFee?: number;
  permitFee?: number;
  complianceFee?: number;
  activityAmount?: number;
  hotelSelections?: Array<{ day: number; name: string; isDefault: boolean; amount: number }>;
  addons?: Array<{ name: string; amount: number; quantity?: number; priceBasis?: string }>;
  flights?: Awaited<ReturnType<typeof packageFlightSummary>>;
  status: string;
  paymentStatus: string;
  createdAt: string;
  trip: {
    title: string;
    slug: string;
    destination: string;
    country: string;
    pickupLocation?: string;
    images: string[];
    itinerary: ItineraryItem[];
  };
  payment?: {
    razorpayOrderId?: string;
    razorpayPaymentId?: string;
    method?: string;
    currency?: string;
    notes?: { confirmationToken?: string };
  };
}

export async function getAuthorizedBookingConfirmation(reference: string, token?: string) {
  if (!reference) return null;
  await connectDB();
  const booking = await (await tenantModel(Booking)).findOne({ bookingNumber: reference })
    .populate("trip", "title slug destination country pickupLocation images itinerary")
    .populate("payment", "razorpayOrderId razorpayPaymentId method currency notes")
    .lean();
  if (!booking) return null;

  const user = await currentUser();
  const ownsBooking = Boolean(user && booking.traveler && String(booking.traveler) === user.id);
  // Agency staff (this business, enforced by tenantModel) and the platform admin may open any booking.
  const isAdmin = user?.role === "admin" || user?.role === "tenant" || user?.role === "tenant_employee";
  const payment = booking.payment as unknown as { notes?: { confirmationToken?: string } } | undefined;
  const validToken = Boolean(token && payment?.notes?.confirmationToken && token === payment.notes.confirmationToken);
  if (!ownsBooking && !isAdmin && !validToken) return null;

  const data = serialize(booking) as unknown as BookingConfirmation;
  data.flights = await packageFlightSummary(booking.businessId, booking as never).catch(() => null);
  if (data.payment?.notes) delete data.payment.notes;
  return data;
}

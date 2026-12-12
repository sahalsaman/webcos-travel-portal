import { Schema, model, models, type InferSchemaType } from "mongoose";
import { dropStaleModel } from "@/lib/dev-models";
import { BOOKING_STATUSES, PAYMENT_STATUSES } from "@/lib/constants";

const TravelerDetailsSchema = new Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true },
    phone: { type: String, required: true },
    travellers: { type: Number, default: 1, min: 1 },
    departureCity: { type: String, default: "" },
    // Where the traveller starts from (IATA airport code), used for flights.
    fromAirport: { type: String, default: "" },
    adults: { type: Number, default: 1, min: 0 },
    childrenWithBed: { type: Number, default: 0, min: 0 },
    childrenWithoutBed: { type: Number, default: 0, min: 0 },
    infants: { type: Number, default: 0, min: 0 },
    notes: String,
  },
  { _id: false },
);

const ComplianceDocumentSchema = new Schema({ label:{type:String,required:true}, fileId:{type:String,required:true}, fileName:{type:String,required:true} },{_id:false});
const ComplianceAnswerSchema = new Schema({ hasDocument:{type:Boolean,required:true}, documents:{type:[ComplianceDocumentSchema],default:[]} },{_id:false});

const BookingSchema = new Schema(
  {
  businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    bookingNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    trip: { type: Schema.Types.ObjectId, ref: "Trip", required: true, index: true },
    traveler: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    // Set when booked through a white-label link; null for direct bookings.
    partner: { type: Schema.Types.ObjectId, ref: "Partner", default: null, index: true },
    partnerTrip: { type: Schema.Types.ObjectId, ref: "PartnerTrip", default: null },

    travelerDetails: { type: TravelerDetailsSchema, required: true },
    travelCompliance: { visa:{type:ComplianceAnswerSchema,default:null}, permit:{type:ComplianceAnswerSchema,default:null} },
    // Per traveller: [{ label, type: ADT|CHD|INF, visa?: {hasDocument, documents}, permit?: {...} }].
    travellerCompliance: { type: Schema.Types.Mixed, default: null },
    // Package + flights: the traveller asked for flights; held Benzy itineraries
    // paid in the same Razorpay order (flightAmount is outside the package price).
    wantsFlight: { type: Boolean, default: false },
    flightAmount: { type: Number, default: 0, min: 0 },
    flightTransactionIds: { type: [Number], default: [] },
    flightStatus: { type: String, default: "" },
    // Traveller's hotel choice per day and add-ons, priced from the package
    // ([{ day, name, unitPrice, priceBasis, quantity, amount }]); extrasAmount is inside totalAmount.
    hotelSelections: { type: Schema.Types.Mixed, default: [] },
    addons: { type: Schema.Types.Mixed, default: [] },
    extrasAmount: { type: Number, default: 0 },
    // Per-room packages: rooms booked and each night's hotel, room category and charges (inside totalAmount).
    // Included and add-on activities ([{ id, day, date, name, adultPrice, lines, amount, included }]); activityAmount is their sum.
    activityCharges: { type: Schema.Types.Mixed, default: [] },
    rooms: { type: Number, default: 0 },
    stayNights: { type: Schema.Types.Mixed, default: [] },
    stayAmount: { type: Number, default: 0 },
    // Package price per traveller type (adults, children, infants; free ones) — lib/child-pricing.ts.
    packageAmount: { type: Number, default: 0 },
    priceLines: { type: [{ type: { type: String }, label: String, count: Number, free: Number, unitPrice: Number, amount: Number, _id: false }], default: [] },
    visaFee: { type: Number, default: 0, min: 0 },
    permitFee: { type: Number, default: 0, min: 0 },
    complianceFee: { type: Number, default: 0, min: 0 },
    activityAmount: { type: Number, default: 0, min: 0 },
    seats: { type: Number, required: true, min: 1 },
    // Optional at schema level so legacy bookings remain editable. All new
    // booking entry points populate these snapshot dates.
    travelStartDate: { type: Date, default: null },
    travelEndDate: { type: Date, default: null },

    // Pricing snapshot at time of booking (per seat unless noted).
    basePrice: { type: Number, required: true },
    commission: { type: Number, default: 0 },
    platformFee: { type: Number, default: 0 }, // total
    sellingPrice: { type: Number, required: true }, // per seat
    totalAmount: { type: Number, required: true }, // traveler pays (total)
    partnerEarnings: { type: Number, default: 0 }, // total
    adminEarnings: { type: Number, default: 0 }, // total

    status: { type: String, enum: BOOKING_STATUSES, default: "pending", index: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "created", index: true },
    payment: { type: Schema.Types.ObjectId, ref: "Payment", default: null },
    // Tracks whether this booking currently occupies fixed-departure inventory.
    // This makes payment verification and cancellation idempotent.
    inventoryReserved: { type: Boolean, default: false, index: true },
    // Unpaid online checkouts release their seats after this time (lib/seat-holds.ts).
    holdExpiresAt: { type: Date, default: null, index: true },
    holdExpired: { type: Boolean, default: false },
  },
  { timestamps: true },
);

BookingSchema.index({ paymentStatus: 1, createdAt: -1 });
BookingSchema.index({ paymentStatus: 1, trip: 1 });
BookingSchema.index({ traveler: 1, createdAt: -1 });
BookingSchema.index({ partner: 1, createdAt: -1 });

export type BookingDoc = InferSchemaType<typeof BookingSchema> & { _id: string };

dropStaleModel("Booking", BookingSchema);
export default models.Booking || model("Booking", BookingSchema);

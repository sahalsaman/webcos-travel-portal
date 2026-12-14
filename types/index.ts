import type {
  Role,
  TripStatus,
  TripCategory,
  Climate,
  PackageType,
  PackageService,
  PartnerStatus,
  PartnerType,
  BookingStatus,
  PaymentStatus,
  CommissionStatus,
  OFFER_CARD_STATUSES,
  EmployeeStatus,
  TenantPortalPageKey,
  SupplierStatus,
  SupplierType,
  CampaignStatus,
  CampaignChannel,
  PayrollStatus,
  QuotationStatus,
  LeadStatus,
  LeadSource,
  VisaStatus,
  TicketType, TicketStatus, HotelReservationStatus,
  ExpenseStatus,
  InvoiceStatus,
  ReputationPlatform,
  ReputationSentiment,
  ReputationStatus,
  AttendanceStatus, PerformanceStatus, LeaveType, LeaveRequestStatus, HrTaskPriority, HrTaskStatus,
  ActivityStatus, ActivityTypeStatus, ActivityBookingStatus,
} from "@/lib/constants";

/** Plain (serialized) shapes returned to client components. */

export interface ItineraryItem {
  day: number;
  title: string;
  description: string;
  specials?: string[];
  highlights?: ItineraryHighlight[];
  schedule?: ItineraryScheduleItem[];
  transports?: ItineraryTransport[];
  hotels?: ItineraryHotel[];
  meals?: ItineraryMeal[];
  sightseeing?: SightseeingPlace[];
  activity?: ActivityItem[];
}

export interface ItineraryHighlight {
  image: string;
}

export interface ItineraryScheduleItem {
  time: string;
  title: string;
  description: string;
}

export interface ItineraryTransport {
  /** Inventory vehicle; empty for a temporary transport described by title/description. */
  vehicle_id?: VehicleDTO | string | null;
  title?: string;
  description?: string;
}

export interface ItineraryHotel {
  hotel_id?: HotelDTO | string | null;
  name?: string;
  description?: string;
  image?: string;
  temporary?: boolean;
  isDefault?: boolean;
  extraPrice?: number;
  priceBasis?: string;
  room_id?: string | null;
  roomName?: string;
  /** Cost per person for this night (room rate ÷ 2); the default option's cost is added to the package price. */
  cost?: number;
  /** Room rate per night (per-room packages). */
  roomRate?: number;
  /** Guests one room sleeps (temporary hotels). */
  capacity?: number;
  /** Temporary hotel: most adults per room (0 = capacity) and the charge per night for each adult above capacity. */
  maxAdults?: number;
  extraAdultPrice?: number;
}

export interface PackageAddon { _id?: string; name: string; image: string; description: string; price: number; priceBasis: string }

export type ItineraryMeal = "breakfast" | "lunch" | "dinner";

export interface SightseeingPlace {
  name: string;
  description: string;
  image: string;
}

export interface ActivityItem {
  /** Set when an existing inventory activity was selected. */
  activity_id?: string | null;
  name: string;
  description: string;
  image: string;
  /** Cost per person, added to the package price. */
  price?: number;
}

export interface ChildPolicyDTO { freeChildren?: number; freeInfants?: number; childWithBedPrice?: number | null; childWithoutBedPrice?: number | null; infantPrice?: number | null; priceUnit?: "amount" | "percent" }
export interface PriceBreakdownDTO { auto?: boolean; ownCost?: number; hotelCost?: number; activityCost?: number }

export interface TripDTO {
  _id: string;
  title: string;
  slug: string;
  destination: string;
  country: string;
  visaRequired?: boolean;
  visaNote?: string;
  visaDocuments?: string[];
  visaFee?: number;
  permitRequired?: boolean;
  permitNote?: string;
  permitDocuments?: string[];
  permitFee?: number;
  description: string;
  images: string[];
  itinerary: ItineraryItem[];
  inclusions: string[];
  includedServices?: PackageService[];
  exclusions: string[];
  holidayPackage?: boolean;
  supplierPackage?: boolean;
  supplier?: SupplierDTO | string | null;
  fixedPrice?: boolean;
  childPolicy?: ChildPolicyDTO;
  priceBreakdown?: PriceBreakdownDTO;
  addonActivities?: Array<{ activity_id: string | ActivityDTO; day?: number }>;
  /** Storefront only: the package's own season price (basePrice there = full price for one adult). */
  packagePrice?: number;
  basePrice: number;
  seasonalPrices?: Array<{ name: string; climate?: Climate | ""; startDate?: string; endDate?: string; price: number; offerPrice?: number; agentPrice?: number }>;
  durationDays?: number;
  /** Nights of the package (days or days − 1); empty = days − 1. */
  durationNights?: number;
  totalSeats: number;
  availableSeats: number;
  startDate: string;
  endDate: string;
  pickupLocation: string;
  pickupMapUrl?: string;
  addons?: PackageAddon[];
  pickupAirport?: string;
  departureCities?: string[];
  category: TripCategory;
  packageType: PackageType;
  climate?: Climate | "";
  status: TripStatus;
  featured: boolean;
  tags: string[];
  rating: number;
  reviewCount: number;
  createdAt: string;
}

export interface DestinationDTO {
  _id: string;
  title: string;
  description: string;
  images: string[];
  basePrice: number;
  status: "active" | "inactive";
  featured: boolean;
  tags: string[];
  popular: boolean;
  country: string;
  countryCode: string;
  createdAt: string;
}

export interface ActivityTypeDTO {
  _id: string;
  name: string;
  slug: string;
  description: string;
  image: string;
  status: ActivityTypeStatus;
  featured: boolean;
  sortOrder: number;
  createdAt: string;
}

export interface ActivityDTO {
  /** Shown on the website and bookable on its own (missing = true). */
  directBooking?: boolean;
  _id: string;
  title: string;
  slug: string;
  type: string | Pick<ActivityTypeDTO, "_id" | "name" | "slug">;
  destination: string;
  country: string;
  shortDescription: string;
  description: string;
  images: string[];
  basePrice: number;
  childPrice?: number;
  freeChildren?: number;
  freeInfants?: number;
  infantPrice?: number | null;
  originalPrice: number;
  seasonalPrices?: Array<{ name: string; startDate?: string; endDate?: string; price: number; offerPrice?: number; childPrice?: number; agentPrice?: number }>;
  duration: string;
  highlights: string[];
  inclusions: string[];
  exclusions: string[];
  importantInfo: string[];
  meetingPoint: string;
  seasonal: boolean;
  bestSelling: boolean;
  featured: boolean;
  status: ActivityStatus;
  rating: number;
  reviewCount: number;
  createdAt: string;
}

export interface ActivityBookingDTO {
  _id: string;
  bookingNumber: string;
  activity: string | Pick<ActivityDTO, "_id" | "title" | "slug" | "destination">;
  name: string;
  email: string;
  phone: string;
  activityDate: string;
  timeSlot: string;
  adults: number;
  children: number;
  totalParticipants: number;
  unitPrice: number;
  totalAmount: number;
  status: ActivityBookingStatus;
  paymentStatus: PaymentStatus;
  notes: string;
  createdAt: string;
}

export interface OfferCardDTO {
  _id: string;
  title: string;
  description: string;
  images: string[];
  href: string;
  ctaLabel: string;
  priceLabel: string;
  status: (typeof OFFER_CARD_STATUSES)[number];
  featured: boolean;
  sortOrder: number;
  tags: string[];
  country: string;
  countryCode: string;
  createdAt: string;
}


export interface UserDTO {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: Role;
  image?: string;
  createdAt?: string;
}

export interface EmployeeDTO {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  designation: string;
  department: string;
  status: EmployeeStatus;
  salary: number;
  joinedAt?: string;
  portalAccess?: boolean;
  portalPages?: TenantPortalPageKey[];
  hrAccess?: "self" | "manage";
  notes?: string;
  createdAt: string;
}

export interface SupplierDTO {
  _id: string;
  companyName: string;
  contactName: string;
  email?: string;
  phone: string;
  type: SupplierType;
  status: SupplierStatus;
  country: string;
  countryCode: string;
  city: string;
  address: string;
  taxId: string;
  commissionRate: number;
  notes: string;
  createdAt: string;
}

export interface InventoryAssetDTO {
  _id: string;
  supplier: SupplierDTO | string;
  kind: "hotel" | "vehicle";
  name: string;
  vehicleType?: string;
  numberOfVehicle?: number;
  remark?: string;
  vehicles?: Array<{ name: string; type: string; numberOfVehicles: number; remark: string }>;
  image: string;
  images?: string[];
  description: string;
  status?: "active" | "inactive";
  propertyHighlights?: string[];
  country?: string;
  state?: string;
  city?: string;
  googleMapsUrl?: string;
  latitude?: number | null;
  longitude?: number | null;
  directHotelBooking?: boolean;
  additionalTax?: boolean;
  taxLabel?: string;
  taxPercentage?: number;
  facilities: string[];
  rooms?: Array<{ _id?: string; name?: string; description?: string; category: string; roomType?: string; bedType?: string; viewType?: string; capacity: number; freeChildren?: number; numberOfRooms: number; availableRooms?: number; occupiedRooms?: number; reservedRooms?: number; maintenanceRooms?: number; price: number; seasonalPrices?: Array<{ name: string; startDate?: string; endDate?: string; mealPlan?: string; adultPrice?: number; childPrice?: number; extraAdultPrice?: number; extraBedPrice?: number; price: number; offerPrice?: number; agentPrice?: number }>; agentPrice?: number; amenities: string[] }>;
  additianalInclude?: Array<{ _id?: string; name: string; description: string; price: number }>;
  createdAt: string;
}

export interface HotelDTO {
  _id: string;
  supplier: SupplierDTO | string;
  name: string;
  image: string;
  description: string;
  directHotelBooking: boolean;
  facilities: string[];
  createdAt: string;
}

export interface VehicleDTO {
  _id: string;
  supplier: SupplierDTO | string;
  name: string;
  vehicleType: string;
  image: string;
  description: string;
  facilities: string[];
  createdAt: string;
}

export interface CampaignDTO {
  _id: string;
  name: string;
  channel: CampaignChannel;
  status: CampaignStatus;
  targetAudience: string;
  budget: number;
  spent: number;
  startDate: string;
  endDate?: string | null;
  owner: string;
  description: string;
  notes: string;
  createdAt: string;
  leadCount?: number;
}

export interface LeadDTO {
  _id: string;
  leadNumber: string;
  customerName: string;
  email?: string;
  phone: string;
  destination: string;
  travelDate?: string | null;
  travelers: number;
  budget: number;
  source: LeadSource;
  status: LeadStatus;
  campaign?: string | Pick<CampaignDTO, "_id" | "name" | "channel"> | null;
  quotation?: string | Pick<QuotationDTO, "_id" | "quotationNumber" | "status" | "totalAmount"> | null;
  assignedTo: string;
  notes: string;
  createdAt: string;
}

export interface VisaApplicationDTO {
  _id: string;
  lead?: string | Pick<LeadDTO, "_id" | "leadNumber" | "customerName"> | null;
  customer?: string | Pick<UserDTO, "_id" | "name" | "email" | "phone"> | null;
  visaNumber: string;
  applicantName: string;
  phone: string;
  email?: string;
  passportNumber: string;
  destinationCountry: string;
  visaType: string;
  status: VisaStatus;
  submittedAt?: string | null;
  expectedAt?: string | null;
  completedAt?: string | null;
  bookingNumber: string;
  assignedTo: string;
  notes: string;
  createdAt: string;
}

export interface TicketTrackingDTO { _id:string; lead?:string|Pick<LeadDTO,"_id"|"leadNumber"|"customerName">|null; customer?:string|Pick<UserDTO,"_id"|"name"|"email"|"phone">|null; trackingNumber:string; customerName:string; phone:string; ticketType:TicketType; provider:string; referenceNumber:string; origin:string; destination:string; departureAt:string; arrivalAt?:string|null; travelers:number; amount:number; status:TicketStatus; assignedTo:string; notes:string; createdAt:string; }
export interface HotelReservationDTO { _id:string; lead?:string|Pick<LeadDTO,"_id"|"leadNumber"|"customerName">|null; customer?:string|Pick<UserDTO,"_id"|"name"|"email"|"phone">|null; hotel?:string|null; roomId?:string|null; trackingNumber:string; customerName:string; phone:string; hotelName:string; destination:string; confirmationNumber:string; checkIn:string; checkOut:string; rooms:number; guests:number; roomType:string; mealPlan:string; amount:number; paymentStatus:"created"|"paid"|"failed"|"refunded"; status:HotelReservationStatus; assignedTo:string; notes:string; createdAt:string; }

export interface ExpenseDTO { _id: string; expenseNumber: string; title: string; category: string; tenant: string; amount: number; expenseDate: string; status: ExpenseStatus; paymentReference: string; notes: string; createdAt: string; }
export interface InvoiceDTO { _id: string; invoiceNumber: string; customerName: string; customerEmail?: string; customerPhone: string; description: string; amount: number; issueDate: string; dueDate: string; status: InvoiceStatus; bookingNumber: string; notes: string; createdAt: string; }
export interface ReputationDTO { _id: string; platform: ReputationPlatform; reviewerName: string; rating: number; reviewText: string; reviewUrl: string; sentiment: ReputationSentiment; status: ReputationStatus; assignedTo: string; responseText: string; reviewedAt: string; respondedAt?: string | null; notes: string; createdAt: string; }
type EmployeeRef = string | Pick<EmployeeDTO, "_id" | "name" | "email" | "designation" | "department">;
export interface AttendanceDTO { _id:string; employee:EmployeeRef; date:string; status:AttendanceStatus; checkIn:string; checkOut:string; workHours:number; notes:string; }
export interface AttendanceRegularizationDTO { _id:string; employee:EmployeeRef; date:string; requestedCheckIn:string; requestedCheckOut:string; reason:string; status:"pending"|"approved"|"rejected"; reviewNotes:string; createdAt:string; }
export interface PerformanceReviewDTO { _id:string; employee:EmployeeRef; period:string; score:number; goals:string; achievements:string; feedback:string; reviewer:string; status:PerformanceStatus; createdAt:string; }
export interface LeaveRequestDTO { _id:string; employee:EmployeeRef; type:LeaveType; startDate:string; endDate:string; days:number; status:LeaveRequestStatus; reason:string; adminNotes:string; }
export interface HrTaskDTO { _id:string; employee:EmployeeRef; title:string; description:string; dueDate:string; priority:HrTaskPriority; status:HrTaskStatus; assignedBy:string; completedAt?:string|null; }

export interface PayrollDTO {
  _id: string;
  employee: string | Pick<EmployeeDTO, "_id" | "name" | "email" | "designation" | "department">;
  month: string;
  basicSalary: number;
  allowances: number;
  deductions: number;
  netPay: number;
  status: PayrollStatus;
  paymentDate?: string | null;
  paymentReference: string;
  notes: string;
  createdAt: string;
}

export interface QuotationDTO {
  _id: string;
  quotationNumber: string;
  shareToken: string;
  lead?: string | Pick<LeadDTO, "_id" | "leadNumber" | "customerName"> | null;
  customer?: string | Pick<UserDTO, "_id" | "name" | "email" | "phone"> | null;
  trip?: string | Pick<TripDTO, "_id" | "title" | "destination" | "basePrice"> | null;
  customItinerary?: ItineraryItem[];
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  title: string;
  items: { description: string; quantity: number; unitPrice: number; amount: number }[];
  subtotal: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
  validUntil: string;
  status: QuotationStatus;
  notes: string;
  terms: string;
  policy: string;
  importantInformation: string;
  otherInformation: string;
  createdAt: string;
}

export interface PartnerDTO {
  _id: string;
  user: string | UserDTO;
  businessName: string;
  slug: string;
  partnerType: PartnerType;
  logo?: string;
  bannerImage?: string;
  profileImage?: string;
  bio?: string;
  socialLinks?: { label: string; url: string }[];
  contactEmail?: string;
  contactPhone?: string;
  status: PartnerStatus;
  defaultCommission: number;
  totalEarnings: number;
  pendingEarnings: number;
}

export interface PartnerTripDTO {
  _id: string;
  partner: string | PartnerDTO;
  trip: string | TripDTO;
  partnerSlug: string;
  tripSlug: string;
  commission: number;
  sellingPrice: number;
  active: boolean;
  clicks: number;
  bookings: number;
}

export interface BookingDTO {
  _id: string;
  bookingNumber: string;
  trip: string | TripDTO;
  traveler: string | UserDTO;
  partner?: string | PartnerDTO | null;
  travelerDetails: {
    name: string;
    email: string;
    phone: string;
    travellers: number;
    notes?: string;
  };
  seats: number;
  basePrice: number;
  commission: number;
  platformFee: number;
  sellingPrice: number;
  totalAmount: number;
  partnerEarnings: number;
  adminEarnings: number;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  createdAt: string;
}

export interface CommissionDTO {
  _id: string;
  booking: string;
  partner: string;
  trip: string;
  amount: number;
  platformFee: number;
  status: CommissionStatus;
  createdAt: string;
}

export interface ReviewDTO {
  _id: string;
  trip: string;
  user: UserDTO;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

@AGENTS.md

# Travels Portal — Claude Code handoff

## What this repository is

This is the internal, multi-tenant SaaS portal and API for independent travel agencies. It is **not** the public travel website; the public site lives in the sibling `../voibee` repository and uses this portal's storefront API.

Each agency is a `Business`. The platform holds the business registry and platform administrators; agency data is scoped by `businessId`. An agency's portal host (or the server-set `x-business-slug` for trusted website transport) selects the active business.

Stack: Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Mongoose/MongoDB, Auth.js v5 credentials/JWT, Zod, React Hook Form, Radix UI, Razorpay, Cloudinary, optional Upstash Redis.

## Start here

| Need | Primary locations |
| --- | --- |
| App shell and global styles | `app/layout.tsx`, `app/globals.css`, `components/providers.tsx` |
| Authentication and roles | `auth.ts`, `auth.config.ts`, `lib/session.ts`, `lib/constants.ts` |
| Multi-tenant safety | `lib/business.ts`, `lib/db.ts`, `lib/tenant-db.ts`, `proxy.ts` |
| Mongo schemas | `models/*.ts`, imports consolidated in `models/index.ts` |
| Tenant dashboard pages | `app/(tenant)/` |
| Tenant API | `app/api/tenant/**/route.ts` |
| Public website API | `app/api/storefront/route.ts`, `app/api/storefront/**` |
| Platform owner/admin area | `app/admin/`, `app/api/platform/` |
| Reusable UI | `components/`, especially `components/tenant/` |
| Integrations and domain logic | `lib/` |
| Bootstrap/seed/migration scripts | `scripts/` |
| Automated checks | `tests/` |

## Route map

```text
app/
├── (auth)/login                         # credentials + phone OTP login
├── (tenant)/                            # authenticated agency portal
│   ├── /                                # agency dashboard
│   ├── inventory/                       # packages, destinations, hotels, vehicles, activities
│   ├── lms/                             # leads, bookings, quotations, hotels, flights, visas, tickets
│   ├── finance/                         # earnings, expenses, invoices
│   ├── hrm/                             # employees, attendance, leave, payroll, performance, tasks
│   ├── users/                           # customers, suppliers, partners
│   ├── ai/                              # AI assistant and inventory generation
│   ├── campaigns/, reputation/, reports/
│   ├── site/, settings/, visas/, admin-reminder/
│   └── layout.tsx                       # enforces tenant access and applies tenant branding
├── admin/                               # platform owner: dashboard, tenants, support, invoices
├── docs/                                # in-product docs
└── api/
    ├── auth/                            # Auth.js, registration, phone OTP
    ├── tenant/                          # tenant dashboard CRUD and integrations
    ├── storefront/                      # public website transport API
    ├── platform/                        # platform owner operations
    ├── bookings/, packages/, trips/     # legacy/public-compatible endpoints
    └── payments/, notifications/, ...
```

## Domain model

Tenant models include:

- Core: `User`, `Settings`, `Destination`, `Trip`, `PartnerTrip`, `OfferCard`, `Notification`
- Sales/operations: `Booking`, `Payment`, `Quotation`, `Lead`, `Invoice`, `Expense`, `Commission`, `Campaign`, `Reputation`
- Inventory: `Hotel`, `Vehicle`, `ActivityType`, `Activity`, `InventoryAsset`
- Booking extensions: `FlightBooking`, `HotelReservation`, `ActivityBooking`, `VisaApplication`, `TicketTracking`
- People/HR: `Employee`, `Attendance`, `AttendanceRegularization`, `LeaveRequest`, `Payroll`, `PerformanceReview`, `HrTask`
- External selling: `Partner`, `Supplier`, `Wishlist`, `Review`

Platform-only models are `Business`, `PlatformAdmin`, `PlatformSupportTicket`, and `PlatformSubscriptionInvoice`.

## Non-negotiable tenant rules

1. **Never query a tenant model directly.** Use `await tenantModel(Model)` from `lib/tenant-db.ts`. It stamps new documents with `businessId` and scopes normal queries and aggregations to the active business.
2. **Never accept `businessId` from the browser** to select an agency. `getBusiness()` resolves the business from trusted request context.
3. **Do not turn tenant state into process-global state.** The application intentionally uses request-resolved Mongoose models/connections.
4. **Do not cache tenant-dependent public responses globally.** Redis usage for storefront reads must remain business-safe.
5. **Protect new tenant pages and endpoints.** Pages use `requireTenantPortalAccess()` / role helpers in `lib/session.ts`; APIs must validate the session and operate through tenant-scoped models.
6. **Platform admins and tenants are separate identities.** A platform admin has role `admin` and no `businessId`; tenant roles include `tenant`, `tenant_employee`, `tenant_partner`, and `tenant_traveler`.

`proxy.ts` supplies `x-portal-pathname`, optionally sets a local `DEFAULT_BUSINESS_SLUG`, and rewrites legacy tenant API paths to `/api/tenant/*`.

## Data and request flow

```text
portal host / trusted website proxy
  → getBusiness() resolves active Business from host or x-business-slug
  → tenantModel(Model) scopes reads/writes to businessId
  → route handler / server page returns tenant-only data

browser on public website
  → its Next.js proxy sends fixed x-business-slug
  → /api/storefront allowlisted operation
  → tenant-scoped portal data
```

Auth uses Auth.js JWT sessions. `auth.config.ts` verifies the session's immutable `businessId` still matches an active business on every session read. Do not weaken this check or allow cross-domain cookies.

## Important integrations

- Payments: Razorpay (`lib/razorpay.ts`, `app/api/payments/**`)
- Flights: Benzy (`lib/benzy-flight.ts`, flight routes under storefront/tenant)
- Images/uploads: Cloudinary (`lib/cloudinary*.ts`, tenant upload/integration routes)
- OTP: `lib/phone-otp.ts`
- WhatsApp/Wabis: `lib/wabis.ts`
- PDFs: booking confirmations and package documents (`lib/*pdf*.ts`)
- Public caching: `lib/redis.ts`

Business-specific third-party credentials are stored on the platform `Business` record and read using `getBusinessCredentials()`; never expose secrets to a client component.

## Local development

Requirements: Node 20.19+ and MongoDB.

```sh
npm ci
cp .env.example .env.local
# configure local non-secret values and credentials in .env.local
node --env-file=.env.local scripts/bootstrap-platform.mjs
npm run dev -- --port 3001
```

Do **not** set a global `AUTH_URL`; authentication needs each tenant portal's actual origin. For a local agency portal, use a configured local host such as `voibee.localhost:3001`. Keep production secrets out of version control. Treat any credentials appearing in checked-in examples as placeholders and rotate them before real use.

## Verification

```sh
npm run typecheck
npm run lint
npm test
npm run build
# tenant-isolation integration test, requires its expected MongoDB setup
npm run test:integration
```

Run the narrowest relevant check while iterating, then typecheck/lint for normal code changes. Exercise tenant-boundary behavior whenever changing auth, `Business`, `tenantModel`, storefront routes, or API access control.

## Conventions for changes

- Server pages and route handlers are the default. Add `'use client'` only for interactive components.
- Validate API inputs with the schemas in `lib/validations.ts` or a colocated Zod schema.
- Place tenant dashboard UI in `components/tenant/` and use existing drawers/forms/tables before adding parallel patterns.
- Pair a new resource with its Mongoose model, tenant API endpoints, dashboard page(s), navigation/access key in `lib/constants.ts`, and relevant tests.
- Keep public website design/pages in `../voibee`; add only its portal-facing data contract here.
- Review the installed Next.js documentation under `node_modules/next/dist/docs/` before writing or changing Next.js-specific code. This repository intentionally uses a newer Next.js version with breaking changes.

## Useful scripts and operational caution

`scripts/bootstrap-platform.mjs` provisions the platform registry and initial owner idempotently. Seed/import/migration scripts can touch production-shaped data; inspect their required `BUSINESS_SLUG` and database target before running. Do not run them against live data casually.

# FixMate — On-Demand Device & Home Appliance Repair Booking Platform

FixMate connects customers with background-verified technicians for repairing phones, laptops, ACs, refrigerators, TVs, washing machines and home electrical work. Customers browse approved services, request a repair, track the job through a strict status pipeline, and pay online through Stripe **only after** the job is completed.

This repository is a full-stack submission containing two independent apps:

| App | Folder | Stack |
| --- | --- | --- |
| Client | [`client/`](./client) | Next.js 16 (App Router), React 19, Tailwind CSS v4, shadcn `base-nova` UI, BetterAuth, Recharts, Sonner |
| Server | [`server/`](./server) | Node.js, Express 5, MongoDB driver 8, JWT (`jose`), Stripe |

- **Live URL:** `https://fixmate-client.vercel.app` *(placeholder — replace with your deployed Vercel URL)*
- **Live API URL:** `https://fixmate-api.onrender.com` *(placeholder — replace with your deployed API URL)*

> Deployment to Vercel/Render must be done with your own accounts; see [Deployment](#deployment). Everything runs locally with the steps below.

---

## Demo Accounts (created by the seed script)

| Role | Email | Password |
| --- | --- | --- |
| **Admin** | `admin@fixmate.com` | `Admin@1234` |
| Technician | `tanvir@fixmate.com` | `Tech@1234` |
| Technician | `sadia@fixmate.com` | `Tech@1234` |
| Customer | `nusrat@fixmate.com` | `Customer@123` |
| Customer | `arif@fixmate.com` | `Customer@123` |

- Admin accounts are created **only** by the seed script; public sign-up can only create `customer` or `technician` (the server-side BetterAuth hook sanitises the role, so posting `role: "admin"` at sign-up still creates a customer).
- The seed also inserts 19 services (17 approved, 1 pending, 1 rejected), 10 bookings across every status and 3 paid payments. Run `npm run seed` in `server/` to reset the demo data.

---

## Features

### Public
- **Home page** with hero search, category cards linking to `/services?category=...`, how-it-works steps, featured approved services and testimonials.
- **Browse services** (`/services`) with **server-side search, category / service-mode filters, sorting and pagination**. All filters live in the URL, so they survive a page reload and can be shared.
- **Service detail page** with technician info, pricing, duration, area, availability and a role-aware **Request Repair** dialog for signed-in customers.
- **About** page and custom **404 / error / loading** states.
- Sticky navbar with active-link highlight, avatar dropdown when signed in, mobile hamburger menu; footer with the new **X** logo and social links.
- Dark mode toggle (also `d` hotkey) and toast notifications (Sonner) everywhere.

### Authentication
- BetterAuth (email + password) backed by MongoDB, with extra user fields `role`, `phone`, `area`, `bio`.
- Sign-in and sign-up pages with client + server validation, password visibility toggle, role selection (customer / technician) and safe `next` redirects.
- The Next.js route `GET /api/auth/token` exchanges the BetterAuth session for a short-lived **HS256 JWT** used by the Express API. The API always reloads the user from MongoDB, so role changes take effect immediately.

### Customer dashboard
- Overview with stats, status donut chart and recent requests.
- **My Bookings**: filter by status, job timeline, cancel confirmation modal (allowed only while `requested`), **Pay** button for completed & unpaid jobs (Stripe Checkout), receipts for paid jobs.
- **Payment History** and **Update Profile** (name, phone, area, bio, avatar via ImgBB).

### Technician dashboard
- Overview with stats, status chart and latest requests.
- **Add a Service** and **My Services** (edit, delete, availability switch). The form shows the technician name and email read-only from the signed-in session, and the service image is uploaded from the device through ImgBB (no image URL field). New and edited services go back to `pending` until an admin approves them.
- **Requests**: accept / reject new requests, start accepted jobs, and mark in-progress jobs completed with a required `finalAmount > 0`.

### Admin dashboard
- Overview with revenue, user/booking stats, bookings-by-status donut and revenue-by-category bar chart.
- **Manage Users** with search, role filter and role changes (admins cannot change their own role).
- **Service Approval** with pending / approved / rejected tabs and approve/reject confirmation modals.
- **All Bookings** with status tabs, search and a detail dialog showing the full job timeline.
- **Transactions** with revenue totals and searchable payment table.

### Booking & payment rules enforced on the server
- Status pipeline: `requested → accepted | rejected` (technician), `requested → cancelled` (customer), `accepted → in-progress`, `in-progress → completed` with `finalAmount > 0`. Any other transition is rejected.
- Duplicate active requests for the same service by the same customer are blocked (409).
- Technicians and admins cannot create repair requests.
- Payment is allowed only for a `completed`, `unpaid` booking owned by the requesting customer; the amount always comes from `booking.finalAmount` (never from the client).
- Payments are recorded **once** per Stripe Checkout Session (`unique` index on `payments.stripeSessionId`); the success-page verification endpoint and the Stripe webhook share the same idempotent `recordPayment()` helper.
- Role middlewares `verifyToken`, `verifyCustomer`, `verifyTechnician`, `verifyAdmin` return `401` when unauthenticated and `403` when the role is not allowed.

### Optional features implemented (from the "pick 2–5" list)
1. **Job timeline** — every booking stores `statusHistory` (plus payment) and renders a step-by-step timeline in customer, technician and admin views.
2. **Server-side pagination** — `GET /api/services` returns `{ services, total, page, limit, totalPages }` and `/services` renders numbered pagination.
3. **Dark mode toggle** — `next-themes` with a navbar toggle and `d` shortcut, persisted across visits.

---

## Tech Stack & npm Packages

### Client (`client/package.json`)
| Package | Why |
| --- | --- |
| `next` 16.5.3, `react` 19.3.1, `react-dom` 19.3.1 | App Router framework |
| `better-auth`, `@better-auth/mongo-adapter`, `mongodb` | Authentication and session storage in the `fixmate` database |
| `jose` | Signs the short-lived HS256 JWT for the Express API |
| `@base-ui/react`, `shadcn`, `cn`, `class-variance-authority`, `lucide-react`, `cmdk`, `embla-carousel-react`, `input-otp`, `react-day-picker`, `react-resizable-panels`, `shiki`, `tw-animate-css` | shadcn `base-nova` UI primitives and icons |
| `tailwindcss` v4, `@tailwindcss/postcss` | Styling |
| `recharts` | Dashboard donut and bar charts |
| `sonner` | Toast notifications |
| `next-themes` | Light / dark theme |
| `date-fns` | Date helpers used by UI primitives |

Dev tooling: `typescript`, `eslint`, `eslint-config-next`, `prettier`, `prettier-plugin-tailwindcss`.

### Server (`server/package.json`)
| Package | Why |
| --- | --- |
| `express` 5 | REST API |
| `mongodb` 8 | Native MongoDB driver |
| `jose` | Verifies the HS256 JWTs issued by the client |
| `stripe` 23 | Checkout Sessions, webhook verification, session lookup |
| `cors` | Allow-list of frontend origins |
| `dotenv` | Env loading |
| `nodemon` (dev) | Auto-restart during development |

Node `crypto.scrypt` is used by the seed script to hash BetterAuth credentials without installing `better-auth` on the server.

---

## Project Structure

```
assi-9/
├── README.md
├── client/                     # Next.js 16 app (own git repo)
│   ├── app/
│   │   ├── (public)/           # Home, services, about, payment success/cancel
│   │   ├── (auth)/             # Sign-in, sign-up
│   │   ├── api/auth/           # BetterAuth handler + JWT token route
│   │   └── dashboard/          # customer / technician / admin / profile
│   ├── components/
│   │   ├── site/               # navbar, footer, logo, theme toggle, request dialog
│   │   ├── shared/             # badges, stat cards, service card, timeline, modals
│   │   ├── dashboard/          # dashboard shell, charts, service form
│   │   └── ui/                 # shadcn base-nova primitives
│   ├── lib/                    # auth, auth-client, api client, types, constants, imgbb
│   └── README.md
└── server/                     # Express API (own git repo)
    ├── index.js                # app wiring, CORS, Stripe webhook, error handling
    ├── db.js                   # Mongo client + collection accessors (DB_NAME=fixmate)
    ├── stripe.js
    ├── middleware/auth.js      # verifyToken, verifyCustomer, verifyTechnician, verifyAdmin
    ├── routes/                 # services, bookings, payments, users, admin
    ├── utils/                  # validators, payments.recordPayment
    ├── tests/                  # recordPayment idempotency unit check
    ├── seed.js                 # demo users, services, bookings, payments
    └── README.md
```

---

## Environment Variables

Never commit `.env` / `.env.local`. Copy the templates and fill in your own values.

### `server/.env` (from `server/.env.example`)
| Variable | Description |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string (Atlas or local) |
| `DB_NAME` | Database name, `fixmate` (keeps data isolated from other databases on the cluster) |
| `PORT` | API port, default `5000` |
| `JWT_SECRET` | Long random string; **must match** the client |
| `STRIPE_SECRET_KEY` | Stripe test secret key `sk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret `whsec_...` (from `stripe listen` locally or the dashboard endpoint) |
| `CLIENT_URL` | Frontend origin used for Stripe redirects and CORS, e.g. `http://localhost:3000` |
| `ALLOWED_ORIGINS` | Optional comma-separated extra origins (e.g. production domain) |

### `client/.env.local` (from `client/.env.example`)
| Variable | Description |
| --- | --- |
| `BETTER_AUTH_SECRET` | Long random secret for BetterAuth |
| `BETTER_AUTH_URL` | Public URL of the client, e.g. `http://localhost:3000` |
| `MONGODB_URI` | Same MongoDB cluster as the server |
| `DB_NAME` | `fixmate` — must match the server |
| `JWT_SECRET` | Must equal the server's `JWT_SECRET` |
| `NEXT_PUBLIC_API_URL` | Express API base URL, e.g. `http://localhost:5000` |
| `NEXT_PUBLIC_APP_URL` | Client base URL, e.g. `http://localhost:3000` |
| `TRUSTED_ORIGINS` | Optional comma-separated extra origins for BetterAuth |
| `NEXT_PUBLIC_IMGBB_API_KEY` | ImgBB API key used to upload service and profile images |

---

## Local Setup

Prerequisites: Node.js 20+ (tested on 24), npm, a MongoDB database (Atlas or local), a Stripe test account.

```bash
# 1. Server
cd server
npm install
# create .env from .env.example and fill values
npm run seed        # resets fixmate collections and inserts demo data
npm run dev         # http://localhost:5000

# 2. Client (second terminal)
cd client
npm install
# create .env.local from .env.example and fill values
npm run dev         # http://localhost:3000
```

- **Stripe webhook locally (optional):** `stripe listen --forward-to localhost:5000/api/payments/webhook`, then put the printed `whsec_...` in `server/.env` as `STRIPE_WEBHOOK_SECRET` and restart the API. The success page `GET /api/payments/verify?session_id=...` also records payments without the webhook, so checkout works even before the webhook is configured.
- **ImgBB:** create a free API key at <https://api.imgbb.com/> and set `NEXT_PUBLIC_IMGBB_API_KEY` in `client/.env.local`. Service images and profile photos are uploaded from your device through ImgBB, so uploads show a clear error until the key is set.

### Useful scripts
| Folder | Command | What it does |
| --- | --- | --- |
| `server` | `npm run dev` | Start API with nodemon |
| `server` | `npm start` | Start API |
| `server` | `npm run seed` | Reset `fixmate` data to the demo state |
| `server` | `npm test` | Idempotency check for `recordPayment()` (inserts and removes its own test docs) |
| `client` | `npm run dev` / `npm run build` / `npm start` | Next.js dev / production build / serve |
| `client` | `npm run lint`, `npm run typecheck` | ESLint and TypeScript checks |

---

## API Overview (Express, port 5000)

| Method & path | Access | Purpose |
| --- | --- | --- |
| `GET /api/services` | Public | Search (`search`), filter (`category`, `mode`), sort (`sort`), paginate (`page`, `limit`) approved & available services |
| `GET /api/services/:id` | Public | Service detail with technician info (approved only) |
| `GET /api/services/mine` | Technician | Own services (all approval states) |
| `POST /api/services` | Technician | Create a service (`pending` until approved) |
| `PATCH /api/services/:id`, `DELETE /api/services/:id` | Technician (owner) | Edit (resets to `pending`) / delete |
| `PATCH /api/services/:id/availability` | Technician (owner) | Toggle availability |
| `POST /api/bookings` | Customer | Request a repair |
| `GET /api/bookings/my` | Customer | Own bookings with status history |
| `PATCH /api/bookings/:id/cancel` | Customer (owner) | Cancel while `requested` |
| `GET /api/bookings/technician` | Technician | Assigned bookings |
| `PATCH /api/bookings/:id/status` | Technician (assigned) | Accept / reject / start / complete (`finalAmount > 0`) |
| `POST /api/payments/create-checkout-session` | Customer (owner) | Stripe Checkout for a completed, unpaid booking |
| `GET /api/payments/verify?session_id=` | Customer (owner) | Verify session and record payment once |
| `GET /api/payments/my` | Customer | Own payments |
| `POST /api/payments/webhook` | Stripe | Raw-body webhook (`checkout.session.completed`) calling `recordPayment()` |
| `PATCH /api/users/profile` | Any signed-in user | Update name, phone, area, bio, image |
| `GET /api/admin/users`, `PATCH /api/admin/users/:id/role` | Admin | List users, change role (not own) |
| `GET /api/admin/services`, `PATCH /api/admin/services/:id/approval` | Admin | All services; approve or reject |
| `GET /api/admin/bookings`, `GET /api/admin/payments` | Admin | All bookings and transactions |

The four FixMate-owned business/auth collections are `user`, `services`, `bookings`, `payments` (BetterAuth also uses `session`, `account`, `verification`) inside the `fixmate` database.

---

## Deployment

1. **Client → Vercel:** import the `client/` folder. Set all variables from `client/.env.example` (`NEXT_PUBLIC_API_URL` = deployed API URL, `NEXT_PUBLIC_APP_URL` / `BETTER_AUTH_URL` = Vercel URL, `TRUSTED_ORIGINS` = Vercel URL if custom). Add the Vercel URL to `ALLOWED_ORIGINS` on the API.
2. **Server → Render / Railway / any Node host:** root `server/`, build `npm install`, start `npm start`. Set every variable from `server/.env.example`, with `CLIENT_URL` = Vercel URL.
3. **CORS & trusted origins:** `CLIENT_URL` plus `ALLOWED_ORIGINS` (server) and `BETTER_AUTH_URL` plus `TRUSTED_ORIGINS` (client) must include the deployed frontend origin.
4. **Stripe webhook:** in the Stripe dashboard add an endpoint `https://<api-domain>/api/payments/webhook` for `checkout.session.completed`, then set the signing secret as `STRIPE_WEBHOOK_SECRET` on the server. Use live/test keys consistently with `STRIPE_SECRET_KEY`.
5. **Database:** point both apps at the same MongoDB cluster with `DB_NAME=fixmate`, run `npm run seed` once on the server environment, then change the seeded passwords or remove demo accounts if the site is public.

---

## Known Notes
- The checked-in `.env` files are local-only and excluded from git; use your own valid Stripe test keys — the API returns a clear `502` message if Stripe rejects `STRIPE_SECRET_KEY`.
- Google sign-in is not included; authentication is email + password.
- The seed script wipes FixMate collections before inserting demo data.

## Git History
- `client/`: 33 commits (scaffold, dependencies/UI, theme, auth, API client, layout, site chrome, shared components, public pages, auth pages, each dashboard area, profile, upload-only ImgBB forms, auth/redirect polish, navbar dropdown fix, README).
- `server/`: 15 commits (setup, DB, auth middleware, services, bookings, payments, profile, admin, app wiring, seed, Stripe error handling, tests, cancel concurrency guard, README).

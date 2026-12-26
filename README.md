# FixMate — Server (Express + MongoDB + Stripe)

REST API for the FixMate repair booking platform. Database: MongoDB, isolated as `fixmate` (`DB_NAME=fixmate`).

- **Live API URL:** `https://fixmate-api.onrender.com` *(placeholder — replace after deploying)*

## Quick start

```bash
npm install
# copy .env.example to .env and fill in values
npm run seed      # resets FixMate collections and inserts demo users, services, bookings, payments
npm run dev       # http://localhost:5000
```

Seeded accounts:

| Role | Email | Password |
| --- | --- | --- |
| Admin | `admin@fixmate.com` | `Admin@1234` |
| Technician | `tanvir@fixmate.com` | `Tech@1234` |
| Technician | `sadia@fixmate.com` | `Tech@1234` |
| Customer | `nusrat@fixmate.com` | `Customer@123` |
| Customer | `arif@fixmate.com` | `Customer@123` |

The seed hashes passwords with Node `scrypt` using the same parameters BetterAuth uses, and inserts matching `user` + credential `account` documents, so seeded users can sign in through the client's BetterAuth endpoint. Admin accounts exist only through the seed script.

## Environment variables (`.env`)

| Variable | Description |
| --- | --- |
| `MONGODB_URI` | MongoDB connection string |
| `DB_NAME` | `fixmate` |
| `PORT` | API port, default `5000` |
| `JWT_SECRET` | Must match the client's `JWT_SECRET` |
| `STRIPE_SECRET_KEY` | Stripe test/live secret key |
| `STRIPE_WEBHOOK_SECRET` | Webhook signing secret (`whsec_...`); when empty the webhook returns 503 and the success-page verify endpoint still records payments |
| `CLIENT_URL` | Frontend origin for Stripe success/cancel URLs and CORS (`http://localhost:3000`) |
| `ALLOWED_ORIGINS` | Optional comma-separated extra allowed origins |

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start with nodemon |
| `npm start` | Start API |
| `npm run seed` | Reset demo data in `fixmate` |
| `npm test` | `recordPayment()` idempotency unit check (creates and removes its own test documents) |

## Collections

- `user` — BetterAuth users plus `role` (`customer` / `technician` / `admin`), `phone`, `area`, `bio`, `image`.
- `services` — technician listings with `category`, `basePrice`, `estimatedDuration`, `serviceMode`, `serviceArea`, `image`, `approvalStatus` (`pending` / `approved` / `rejected`), `isAvailable`.
- `bookings` — snapshot of service/customer/technician details, `status`, `finalAmount`, `paymentStatus`, `transactionId`, `paidAt`, `statusHistory`.
- `payments` — one document per paid Stripe Checkout Session; unique index on `stripeSessionId`.
- BetterAuth also stores `session`, `account`, `verification`.

## API reference

| Method & path | Access | Notes |
| --- | --- | --- |
| `GET /api/services` | Public | Query: `search`, `category`, `mode`, `sort` (`newest`, `price_asc`, `price_desc`), `page`, `limit`. Returns `{ services, total, page, limit, totalPages }`; only approved + available services. |
| `GET /api/services/:id` | Public | Approved service with technician name/area/bio/image. |
| `GET /api/services/mine` | Technician | All own services regardless of approval. |
| `POST /api/services` | Technician | Creates a service as `pending`. |
| `PATCH /api/services/:id` | Technician (owner) | Updates and resets `approvalStatus` to `pending`. |
| `PATCH /api/services/:id/availability` | Technician (owner) | `{ isAvailable: boolean }`. |
| `DELETE /api/services/:id` | Technician (owner) | Deletes own service. |
| `POST /api/bookings` | Customer | `{ serviceId, customerPhone, address, preferredDate, problemDescription }`; blocks past dates, short problems, duplicate active requests (409) and non-customers. |
| `GET /api/bookings/my` | Customer | Own bookings with `statusHistory`. |
| `PATCH /api/bookings/:id/cancel` | Customer (owner) | Allowed only while `requested`. |
| `GET /api/bookings/technician` | Technician | Bookings assigned to the technician. |
| `PATCH /api/bookings/:id/status` | Technician (assigned) | Allowed: `requested → accepted`, `requested → rejected`, `accepted → in-progress`, `in-progress → completed` (requires `finalAmount > 0`). |
| `POST /api/payments/create-checkout-session` | Customer (owner) | Only for `completed` + `unpaid` bookings; amount taken from `booking.finalAmount`; returns `{ url, sessionId }`. |
| `GET /api/payments/verify?session_id=` | Customer (owner) | Retrieves the session from Stripe and calls `recordPayment()`; rejects sessions that are not paid or belong to another customer. |
| `GET /api/payments/my` | Customer | Own payment history. |
| `POST /api/payments/webhook` | Stripe | Raw-body route registered before `express.json()`; verifies signature and handles `checkout.session.completed`. |
| `PATCH /api/users/profile` | Signed-in user | Updates `name`, `phone`, `area`, `bio`, `image`; ignores `role` / `email`. |
| `GET /api/admin/users` | Admin | All users with `role`. |
| `PATCH /api/admin/users/:id/role` | Admin | Role must be `customer`, `technician` or `admin`; cannot change own role. |
| `GET /api/admin/services` | Admin | All services, pending first. |
| `PATCH /api/admin/services/:id/approval` | Admin | `{ approvalStatus: "approved" \| "rejected" }`. |
| `GET /api/admin/bookings` | Admin | All bookings. |
| `GET /api/admin/payments` | Admin | All transactions. |

### Middlewares (`middleware/auth.js`)
- `verifyToken` — verifies the Bearer JWT with `jose`, reloads the user from MongoDB, returns `401` on missing/invalid token.
- `verifyCustomer`, `verifyTechnician`, `verifyAdmin` — return `403` when the role is not allowed.

### Payments (`utils/payments.js`, `routes/payments.js`)
- `recordPayment(session)` validates the session (`paid` + `complete`), the booking (`completed`), and the customer email metadata, then inserts into `payments` once (unique `stripeSessionId`; duplicate-key races are handled) and marks the booking paid.
- Shared by `GET /api/payments/verify` and the webhook, so the payment is never recorded twice.
- If Stripe rejects `STRIPE_SECRET_KEY`, checkout returns `502` with a clear message instead of a generic 500.

## Stripe webhook & deployment

- **Local:** `stripe listen --forward-to localhost:5000/api/payments/webhook` and set `STRIPE_WEBHOOK_SECRET` to the printed `whsec_...`.
- **Production:** add `https://<api-domain>/api/payments/webhook` for `checkout.session.completed` in the Stripe dashboard, set the signing secret, and set `CLIENT_URL` to the deployed frontend URL. Add extra origins to `ALLOWED_ORIGINS` if needed.

## Tests

`npm test` runs `tests/recordPayment.test.mjs`: unpaid sessions are rejected, paid sessions record one payment and mark the booking paid, replays are idempotent, non-completed bookings and mismatched customers are refused. It uses the real `fixmate` DB and cleans up after itself.

import "dotenv/config";
import express from "express";
import cors from "cors";
import { connectToMongoDB, getCollections } from "./db.js";
import { stripe } from "./stripe.js";
import { recordPayment } from "./utils/payments.js";
import servicesRouter from "./routes/services.js";
import bookingsRouter from "./routes/bookings.js";
import paymentsRouter from "./routes/payments.js";
import usersRouter from "./routes/users.js";
import adminRouter from "./routes/admin.js";

if (!process.env.JWT_SECRET) {
  console.error("JWT_SECRET is missing. Add it to the server .env file.");
  process.exit(1);
}

const app = express();
const port = process.env.PORT || 5000;

// Allowed origins: local frontend + production domain(s) from env.
const allowedOrigins = [
  process.env.CLIENT_URL,
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  ...(process.env.ALLOWED_ORIGINS?.split(",") ?? []),
]
  .map((origin) => origin?.trim())
  .filter(Boolean);

app.use(cors({ origin: allowedOrigins }));

let readyPromise;

function ensureReady() {
  if (!readyPromise) {
    readyPromise = (async () => {
      await connectToMongoDB();
      const { payments } = getCollections();
      // Guarantees a Stripe Checkout Session can only ever be stored once.
      await payments.createIndex({ stripeSessionId: 1 }, { unique: true });
    })().catch((err) => {
      readyPromise = null;
      throw err;
    });
  }
  return readyPromise;
}

// Serverless hosts (Vercel) do not run start(), so connect lazily per request.
async function withDatabase(req, res, next) {
  try {
    await ensureReady();
    next();
  } catch (err) {
    next(err);
  }
}

// Stripe needs the raw body for signature verification, so this route is
// registered before express.json().
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json" }),
  withDatabase,
  async (req, res) => {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(503).json({ message: "Stripe webhook is not configured" });
    }

    let event;
    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        req.headers["stripe-signature"],
        webhookSecret
      );
    } catch (err) {
      return res.status(400).json({ message: `Webhook error: ${err.message}` });
    }

    try {
      if (
        event.type === "checkout.session.completed" ||
        event.type === "checkout.session.async_payment_succeeded"
      ) {
        const session = event.data.object;
        if (session.metadata?.bookingId) await recordPayment(session);
      }
      res.json({ received: true });
    } catch (err) {
      console.error("Webhook handling failed:", err);
      res.status(500).json({ message: "Webhook handling failed" });
    }
  }
);

app.use(express.json({ limit: "1mb" }));

app.get("/", (req, res) => {
  res.json({ name: "FixMate API", status: "ok" });
});

app.use(withDatabase);
app.use("/api/services", servicesRouter);
app.use("/api/bookings", bookingsRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/users", usersRouter);
app.use("/api/admin", adminRouter);

app.use((req, res) => {
  res.status(404).json({ message: "Route not found" });
});

// Central error handler: never leak stack traces to clients.
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ message: "Internal server error" });
});

async function start() {
  await ensureReady();
  app.listen(port, () => {
    console.log(`FixMate API listening on port ${port}`);
  });
}

if (process.env.VERCEL !== "1") {
  start().catch((err) => {
    console.error("Failed to start FixMate API:", err);
    process.exit(1);
  });
}

export default app;

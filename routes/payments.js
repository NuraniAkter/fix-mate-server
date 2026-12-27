import { Router } from "express";
import { getCollections, toObjectId } from "../db.js";
import { verifyCustomer, verifyToken } from "../middleware/auth.js";
import { stripe } from "../stripe.js";
import { recordPayment } from "../utils/payments.js";

const router = Router();

// Customer starts Stripe Checkout for a completed, unpaid booking they own.
router.post("/create-checkout-session", verifyToken, verifyCustomer, async (req, res) => {
  const { bookings } = getCollections();
  const bookingObjectId = toObjectId(req.body?.bookingId);
  if (!bookingObjectId) return res.status(400).json({ message: "A valid bookingId is required" });

  const booking = await bookings.findOne({ _id: bookingObjectId });
  if (!booking) return res.status(404).json({ message: "Booking not found" });
  if (booking.customerEmail !== req.user.email) {
    return res.status(403).json({ message: "Forbidden" });
  }
  if (booking.status !== "completed") {
    return res.status(400).json({ message: "Payment is available only after the job is completed" });
  }
  if (booking.paymentStatus === "paid") {
    return res.status(409).json({ message: "This booking is already paid" });
  }
  if (!(booking.finalAmount > 0)) {
    return res.status(400).json({ message: "Booking has no payable amount" });
  }

  const clientUrl = (process.env.CLIENT_URL || "http://localhost:3000").replace(/\/$/, "");

  let session;
  try {
    session = await stripe.checkout.sessions.create({
      mode: "payment",
      allowed_payment_method_types: ["card"],
      customer_email: booking.customerEmail,
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: `FixMate - ${booking.serviceTitle}` },
            unit_amount: Math.round(booking.finalAmount * 100),
          },
          quantity: 1,
        },
      ],
      success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/payment/cancel?bookingId=${booking._id}`,
      metadata: {
        bookingId: String(booking._id),
        customerEmail: booking.customerEmail,
      },
    });
  } catch (err) {
    console.error("Stripe checkout session failed:", err.message);
    if (err.type === "StripeAuthenticationError" || err.statusCode === 401) {
      return res.status(502).json({
        message: "Stripe is not configured correctly on the server. Check STRIPE_SECRET_KEY.",
      });
    }
    return res.status(502).json({ message: "Could not start Stripe checkout. Please try again." });
  }

  res.json({ url: session.url, sessionId: session.id });
});

// Success page calls this with ?session_id=... after Stripe redirects back.
router.get("/verify", verifyToken, verifyCustomer, async (req, res) => {
  const sessionId = typeof req.query.session_id === "string" ? req.query.session_id : "";
  if (!sessionId) return res.status(400).json({ message: "session_id is required" });

  let session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    return res.status(400).json({ message: "Invalid payment session" });
  }

  if (session.metadata?.customerEmail !== req.user.email) {
    return res.status(403).json({ message: "This payment does not belong to you" });
  }

  const result = await recordPayment(session);
  if (!result.success) return res.status(400).json({ message: result.message });

  const { payment } = result;
  res.json({
    success: true,
    bookingId: payment.bookingId,
    serviceTitle: payment.serviceTitle,
    amount: payment.amount,
    currency: payment.currency,
    transactionId: payment.transactionId,
    stripeSessionId: payment.stripeSessionId,
    paidAt: payment.paidAt,
  });
});

// Customer's own payment history.
router.get("/my", verifyToken, verifyCustomer, async (req, res) => {
  const { payments } = getCollections();
  const result = await payments
    .find({ customerEmail: req.user.email })
    .sort({ paidAt: -1 })
    .toArray();
  res.json(result);
});

export default router;

import { getCollections, toObjectId } from "../db.js";

// Records a paid Stripe Checkout Session exactly once and marks the booking paid.
// Shared by the success-page verification endpoint and the Stripe webhook.
export async function recordPayment(session) {
  if (!session || session.payment_status !== "paid" || session.status !== "complete") {
    return { success: false, message: "Payment is not completed" };
  }

  const { bookings, payments } = getCollections();
  const bookingObjectId = toObjectId(session.metadata?.bookingId);
  if (!bookingObjectId) return { success: false, message: "Booking not found" };

  const booking = await bookings.findOne({ _id: bookingObjectId });
  if (!booking) return { success: false, message: "Booking not found" };

  if (session.metadata?.customerEmail && session.metadata.customerEmail !== booking.customerEmail) {
    return { success: false, message: "Payment does not match this booking" };
  }

  if (booking.status !== "completed") {
    return { success: false, message: "Booking is not completed" };
  }

  let payment = await payments.findOne({ stripeSessionId: session.id });

  if (!payment) {
    const paidAt = new Date();
    const paymentIntent =
      typeof session.payment_intent === "string"
        ? session.payment_intent
        : session.payment_intent?.id || `pi_${session.id}`;

    const doc = {
      bookingId: String(booking._id),
      serviceTitle: booking.serviceTitle,
      customerName: booking.customerName,
      customerEmail: booking.customerEmail,
      technicianName: booking.technicianName,
      technicianEmail: booking.technicianEmail,
      amount:
        typeof session.amount_total === "number"
          ? session.amount_total / 100
          : booking.finalAmount,
      currency: session.currency || "usd",
      transactionId: paymentIntent,
      stripeSessionId: session.id,
      paymentStatus: "paid",
      paidAt,
    };

    try {
      await payments.insertOne(doc);
      payment = doc;
    } catch (err) {
      // Two requests (webhook + success page) racing: the unique index lets one win.
      if (err?.code === 11000) {
        payment = await payments.findOne({ stripeSessionId: session.id });
      } else {
        throw err;
      }
    }
  }

  if (payment && booking.paymentStatus !== "paid") {
    await bookings.updateOne(
      { _id: booking._id, paymentStatus: { $ne: "paid" } },
      {
        $set: {
          paymentStatus: "paid",
          paidAt: payment.paidAt,
          transactionId: payment.transactionId,
          updatedAt: new Date(),
        },
      }
    );
  }

  if (!payment) return { success: false, message: "Payment could not be saved" };
  return { success: true, payment };
}

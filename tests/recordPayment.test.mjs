import "dotenv/config";
import { ObjectId } from "mongodb";
import { connectToMongoDB, getCollections, client } from "../db.js";

// Unit check for recordPayment idempotency (same path used by webhook + verify).
// Runs against DB_NAME and cleans up the synthetic booking/payment afterwards.
await connectToMongoDB();
const { bookings, payments } = getCollections();
await payments.createIndex({ stripeSessionId: 1 }, { unique: true });

const { recordPayment } = await import("../utils/payments.js");

let failures = 0;
const check = (label, cond, extra = "") => {
  if (cond) console.log(`PASS  ${label}`);
  else {
    failures++;
    console.log(`FAIL  ${label} ${extra}`);
  }
};

const bookingId = new ObjectId();
const sessionId = `cs_test_unit_${Date.now()}`;
const now = new Date();
await bookings.insertOne({
  _id: bookingId,
  serviceId: String(new ObjectId()),
  serviceTitle: "Unit Test Repair",
  serviceImage: "https://example.com/x.jpg",
  category: "Smartphone",
  basePrice: 50,
  technicianName: "Unit Tech",
  technicianEmail: "unit-tech@fixmate.com",
  customerName: "Unit Customer",
  customerEmail: "unit-customer@fixmate.com",
  customerPhone: "+8801700000000",
  address: "Unit test address, Dhaka",
  preferredDate: now,
  problemDescription: "Synthetic booking created by unit test for payment idempotency.",
  status: "completed",
  finalAmount: 64.5,
  paymentStatus: "unpaid",
  statusHistory: [{ status: "requested", changedAt: now }, { status: "completed", changedAt: now }],
  createdAt: now,
  updatedAt: now,
});

const session = {
  id: sessionId,
  status: "complete",
  payment_status: "paid",
  amount_total: 6450,
  currency: "usd",
  payment_intent: "pi_unit_test_123",
  metadata: { bookingId: String(bookingId), customerEmail: "unit-customer@fixmate.com" },
};

// 1. Unpaid session must not record anything.
let res = await recordPayment({ ...session, payment_status: "unpaid" });
check("unpaid session rejected", res.success === false, JSON.stringify(res));
check("no payment stored for unpaid session", (await payments.countDocuments({ stripeSessionId: sessionId })) === 0);

// 2. Completed session records a payment exactly once and marks the booking paid.
res = await recordPayment(session);
check("paid session recorded", res.success === true && res.payment?.amount === 64.5 && res.payment?.transactionId === "pi_unit_test_123", JSON.stringify(res));
check("payment count is 1", (await payments.countDocuments({ stripeSessionId: sessionId })) === 1);
let booking = await bookings.findOne({ _id: bookingId });
check("booking marked paid", booking.paymentStatus === "paid" && booking.transactionId === "pi_unit_test_123", JSON.stringify({ ps: booking.paymentStatus, tx: booking.transactionId }));

// 3. Calling again (webhook after verify) must not create a duplicate or throw.
res = await recordPayment(session);
check("second call succeeds idempotently", res.success === true && res.payment?.stripeSessionId === sessionId, JSON.stringify(res));
check("payment count still 1 after replay", (await payments.countDocuments({ stripeSessionId: sessionId })) === 1);

// 4. Payment for a non-completed booking is refused.
const otherBookingId = new ObjectId();
await bookings.insertOne({ ...booking, _id: otherBookingId, status: "in-progress", paymentStatus: "unpaid" });
res = await recordPayment({ ...session, id: `${sessionId}_other`, metadata: { bookingId: String(otherBookingId), customerEmail: "unit-customer@fixmate.com" } });
check("non-completed booking payment refused", res.success === false, JSON.stringify(res));
check("no payment stored for non-completed booking", (await payments.countDocuments({ stripeSessionId: `${sessionId}_other` })) === 0);

// 5. Mismatched customer metadata is refused.
res = await recordPayment({ ...session, id: `${sessionId}_mismatch`, metadata: { bookingId: String(bookingId), customerEmail: "someone-else@fixmate.com" } });
check("customer mismatch refused", res.success === false, JSON.stringify(res));

// 6. Booking without payment still works if session paid but booking already paid → reuses existing payment.
res = await recordPayment(session);
check("replay on already paid booking still idempotent", res.success === true && (await payments.countDocuments({ stripeSessionId: sessionId })) === 1);

// Cleanup
await payments.deleteMany({ stripeSessionId: { $in: [sessionId, `${sessionId}_other`, `${sessionId}_mismatch`] } });
await bookings.deleteMany({ _id: { $in: [bookingId, otherBookingId] } });
await client.close();
console.log(`\nrecordPayment unit checks done. Failures: ${failures}`);
process.exit(failures ? 1 : 0);

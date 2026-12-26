import { Router } from "express";
import { getCollections, toObjectId } from "../db.js";
import { verifyCustomer, verifyTechnician, verifyToken } from "../middleware/auth.js";
import {
  ACTIVE_STATUSES,
  BOOKING_STATUSES,
  cleanString,
  isDateOnly,
  todayDateOnly,
} from "../utils/validate.js";

const router = Router();

// Allowed technician-driven transitions: requested -> accepted/rejected,
// accepted -> in-progress, in-progress -> completed (with finalAmount > 0).
const TECHNICIAN_TRANSITIONS = {
  requested: ["accepted", "rejected"],
  accepted: ["in-progress"],
  "in-progress": ["completed"],
};

function historyEntry(status) {
  return { status, changedAt: new Date() };
}

// Customer creates a repair request for an approved + available service.
router.post("/", verifyToken, verifyCustomer, async (req, res) => {
  const { services, bookings } = getCollections();
  const { serviceId, customerPhone, address, preferredDate, problemDescription } = req.body ?? {};

  const serviceObjectId = toObjectId(serviceId);
  if (!serviceObjectId) return res.status(400).json({ message: "A valid serviceId is required" });

  const phone = cleanString(customerPhone, { min: 6, max: 20 });
  if (!phone || !/^[+\d][\d\s-]{5,19}$/.test(phone)) {
    return res.status(400).json({ message: "Enter a valid phone number" });
  }
  const cleanAddress = cleanString(address, { min: 5, max: 250 });
  if (!cleanAddress) return res.status(400).json({ message: "Address is required (min 5 characters)" });

  if (!isDateOnly(preferredDate)) {
    return res.status(400).json({ message: "Preferred date must be a valid date" });
  }
  if (preferredDate < todayDateOnly()) {
    return res.status(400).json({ message: "Preferred date cannot be in the past" });
  }

  const problem = cleanString(problemDescription, { min: 20, max: 2000 });
  if (!problem) {
    return res.status(400).json({ message: "Problem description must be at least 20 characters" });
  }

  const service = await services.findOne({
    _id: serviceObjectId,
    approvalStatus: "approved",
    isAvailable: true,
  });
  if (!service) return res.status(404).json({ message: "Service is not available" });

  if (service.technicianEmail === req.user.email) {
    return res.status(400).json({ message: "You cannot request your own service" });
  }

  const duplicate = await bookings.findOne({
    serviceId: String(service._id),
    customerEmail: req.user.email,
    status: { $in: ACTIVE_STATUSES },
  });
  if (duplicate) {
    return res.status(409).json({ message: "You already have an active request for this service" });
  }

  const now = new Date();
  const booking = {
    serviceId: String(service._id),
    serviceTitle: service.title,
    serviceImage: service.image,
    category: service.category,
    basePrice: service.basePrice,
    technicianName: service.technicianName,
    technicianEmail: service.technicianEmail,
    customerName: req.user.name,
    customerEmail: req.user.email,
    customerPhone: phone,
    address: cleanAddress,
    preferredDate: new Date(`${preferredDate}T00:00:00.000Z`),
    problemDescription: problem,
    status: "requested",
    finalAmount: service.basePrice,
    paymentStatus: "unpaid",
    statusHistory: [historyEntry("requested")],
    createdAt: now,
    updatedAt: now,
  };

  const result = await bookings.insertOne(booking);
  res.status(201).json({ _id: result.insertedId, ...booking });
});

// Customer's own bookings only (email always comes from the verified token).
router.get("/my", verifyToken, verifyCustomer, async (req, res) => {
  const { bookings } = getCollections();
  const result = await bookings
    .find({ customerEmail: req.user.email })
    .sort({ createdAt: -1 })
    .toArray();
  res.json(result);
});

// Technician's assigned bookings only.
router.get("/technician", verifyToken, verifyTechnician, async (req, res) => {
  const { bookings } = getCollections();
  const query = { technicianEmail: req.user.email };
  if (typeof req.query.status === "string" && BOOKING_STATUSES.includes(req.query.status)) {
    query.status = req.query.status;
  }
  const result = await bookings.find(query).sort({ createdAt: -1 }).toArray();
  res.json(result);
});

// Customer cancels, but only while the request is still "requested".
router.patch("/:id/cancel", verifyToken, verifyCustomer, async (req, res) => {
  const { bookings } = getCollections();
  const _id = toObjectId(req.params.id);
  if (!_id) return res.status(400).json({ message: "Invalid booking id" });

  const booking = await bookings.findOne({ _id });
  if (!booking) return res.status(404).json({ message: "Booking not found" });
  if (booking.customerEmail !== req.user.email) {
    return res.status(403).json({ message: "Forbidden" });
  }
  if (booking.status !== "requested") {
    return res.status(400).json({ message: "Only requested bookings can be cancelled" });
  }

  const now = new Date();
  const result = await bookings.updateOne(
    { _id, status: "requested" },
    {
      $set: { status: "cancelled", updatedAt: now },
      $push: { statusHistory: historyEntry("cancelled") },
    }
  );
  if (!result.modifiedCount) {
    return res.status(409).json({ message: "Booking was updated by someone else, please refresh" });
  }
  res.json({ ...booking, status: "cancelled", updatedAt: now });
});

// Technician moves the job through the pipeline. Ownership + transition rules
// are enforced here on the server, never on the client.
router.patch("/:id/status", verifyToken, verifyTechnician, async (req, res) => {
  const { bookings } = getCollections();
  const _id = toObjectId(req.params.id);
  if (!_id) return res.status(400).json({ message: "Invalid booking id" });

  const booking = await bookings.findOne({ _id });
  if (!booking) return res.status(404).json({ message: "Booking not found" });
  if (booking.technicianEmail !== req.user.email) {
    return res.status(403).json({ message: "Forbidden" });
  }

  const target = req.body?.status;
  const allowed = TECHNICIAN_TRANSITIONS[booking.status] || [];
  if (typeof target !== "string" || !allowed.includes(target)) {
    return res.status(400).json({
      message: `Cannot change status from "${booking.status}" to "${target}"`,
    });
  }

  const now = new Date();
  const changes = { status: target, updatedAt: now };

  if (target === "completed") {
    const amount =
      typeof req.body?.finalAmount === "number"
        ? req.body.finalAmount
        : typeof req.body?.finalAmount === "string" && req.body.finalAmount.trim() !== ""
          ? Number(req.body.finalAmount)
          : NaN;
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: "Final amount must be a number greater than 0" });
    }
    changes.finalAmount = Math.round(amount * 100) / 100;
    changes.completedAt = now;
  }

  const result = await bookings.updateOne(
    { _id, status: booking.status },
    { $set: changes, $push: { statusHistory: historyEntry(target) } }
  );
  if (!result.modifiedCount) {
    return res.status(409).json({ message: "Booking was updated by someone else, please refresh" });
  }

  res.json({ ...booking, ...changes });
});

export default router;

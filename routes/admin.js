import { Router } from "express";
import { getCollections, toObjectId } from "../db.js";
import { verifyAdmin, verifyToken } from "../middleware/auth.js";
import { BOOKING_STATUSES, ROLES } from "../utils/validate.js";

const router = Router();

// Every admin route requires a valid token AND the admin role.
router.use(verifyToken, verifyAdmin);

router.get("/users", async (req, res) => {
  const { users } = getCollections();
  const result = await users
    .find({}, { projection: { password: 0 } })
    .sort({ createdAt: -1 })
    .toArray();
  res.json(result);
});

router.patch("/users/:id/role", async (req, res) => {
  const { users } = getCollections();
  const _id = toObjectId(req.params.id);
  if (!_id) return res.status(400).json({ message: "Invalid user id" });

  const { role } = req.body ?? {};
  if (!ROLES.includes(role)) {
    return res.status(400).json({ message: "Role must be customer, technician or admin" });
  }
  if (String(req.user._id) === req.params.id) {
    return res.status(400).json({ message: "You cannot change your own role" });
  }

  const updated = await users.findOneAndUpdate(
    { _id },
    { $set: { role, updatedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!updated) return res.status(404).json({ message: "User not found" });
  res.json(updated);
});

router.get("/services", async (req, res) => {
  const { services } = getCollections();
  const query = {};
  if (typeof req.query.status === "string" && ["pending", "approved", "rejected"].includes(req.query.status)) {
    query.approvalStatus = req.query.status;
  }
  const result = await services.find(query).sort({ createdAt: -1 }).toArray();
  // Pending services bubble to the top so they are easy to find.
  const order = { pending: 0, approved: 1, rejected: 2 };
  result.sort((a, b) => (order[a.approvalStatus] ?? 3) - (order[b.approvalStatus] ?? 3));
  res.json(result);
});

router.patch("/services/:id/approval", async (req, res) => {
  const { services } = getCollections();
  const _id = toObjectId(req.params.id);
  if (!_id) return res.status(400).json({ message: "Invalid service id" });

  const { approvalStatus } = req.body ?? {};
  if (!["approved", "rejected"].includes(approvalStatus)) {
    return res.status(400).json({ message: "approvalStatus must be approved or rejected" });
  }

  const updated = await services.findOneAndUpdate(
    { _id },
    { $set: { approvalStatus, reviewedAt: new Date(), updatedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!updated) return res.status(404).json({ message: "Service not found" });
  res.json(updated);
});

router.get("/bookings", async (req, res) => {
  const { bookings } = getCollections();
  const query = {};
  if (typeof req.query.status === "string" && BOOKING_STATUSES.includes(req.query.status)) {
    query.status = req.query.status;
  }
  const result = await bookings.find(query).sort({ createdAt: -1 }).toArray();
  res.json(result);
});

router.get("/payments", async (req, res) => {
  const { payments } = getCollections();
  const result = await payments.find({}).sort({ paidAt: -1 }).toArray();
  res.json(result);
});

export default router;

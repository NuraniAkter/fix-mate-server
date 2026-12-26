import { Router } from "express";
import { escapeRegex, getCollections, toObjectId } from "../db.js";
import { verifyToken, verifyTechnician } from "../middleware/auth.js";
import {
  CATEGORIES,
  SERVICE_MODES,
  cleanString,
  isHttpUrl,
  positiveNumber,
} from "../utils/validate.js";

const router = Router();

function parseServiceInput(body = {}, { partial = false } = {}) {
  const out = {};
  const errors = [];
  const has = (key) => body[key] !== undefined;

  if (!partial || has("title")) {
    const value = cleanString(body.title, { min: 3, max: 120 });
    if (!value) errors.push("Title is required (3-120 characters)");
    else out.title = value;
  }
  if (!partial || has("category")) {
    if (!CATEGORIES.includes(body.category)) errors.push("Choose a valid category");
    else out.category = body.category;
  }
  if (!partial || has("description")) {
    const value = cleanString(body.description, { min: 10, max: 3000 });
    if (!value) errors.push("Description must be at least 10 characters");
    else out.description = value;
  }
  if (!partial || has("basePrice")) {
    const value = positiveNumber(body.basePrice);
    if (value === null) errors.push("Base price must be a positive number");
    else out.basePrice = value;
  }
  if (!partial || has("estimatedDuration")) {
    const value = cleanString(body.estimatedDuration, { min: 2, max: 60 });
    if (!value) errors.push("Estimated duration is required");
    else out.estimatedDuration = value;
  }
  if (!partial || has("serviceMode")) {
    if (!SERVICE_MODES.includes(body.serviceMode)) errors.push("Choose a valid service mode");
    else out.serviceMode = body.serviceMode;
  }
  if (!partial || has("serviceArea")) {
    const value = cleanString(body.serviceArea, { min: 2, max: 120 });
    if (!value) errors.push("Service area is required");
    else out.serviceArea = value;
  }
  if (!partial || has("image")) {
    const value = cleanString(body.image, { min: 10, max: 500 });
    if (!value || !isHttpUrl(value)) errors.push("A service image is required");
    else out.image = value;
  }

  return { out, errors };
}

// Public: server-side search, filter, sort and pagination on approved + available services.
router.get("/", async (req, res) => {
  const { services } = getCollections();
  const query = { approvalStatus: "approved", isAvailable: true };

  const { search, category, serviceMode, sort } = req.query;

  if (typeof category === "string" && CATEGORIES.includes(category)) {
    query.category = category;
  }
  if (typeof serviceMode === "string" && SERVICE_MODES.includes(serviceMode)) {
    query.serviceMode = serviceMode;
  }
  if (typeof search === "string" && search.trim()) {
    const regex = { $regex: escapeRegex(search.trim().slice(0, 100)), $options: "i" };
    query.$or = [
      { title: regex },
      { category: regex },
      { description: regex },
      { technicianName: regex },
    ];
  }

  const sortMap = {
    price_asc: { basePrice: 1 },
    price_desc: { basePrice: -1 },
    newest: { createdAt: -1 },
  };
  const sortSpec = sortMap[sort] ?? sortMap.newest;

  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 9, 1), 50);
  const requestedPage = Math.max(parseInt(req.query.page, 10) || 1, 1);
  const total = await services.countDocuments(query);
  const totalPages = Math.max(Math.ceil(total / limit), 1);
  const page = Math.min(requestedPage, totalPages);

  const items = await services
    .find(query)
    .sort(sortSpec)
    .skip((page - 1) * limit)
    .limit(limit)
    .toArray();

  res.json({ services: items, total, page, limit, totalPages });
});

// Protected technician routes (kept above "/:id" so "mine" is not parsed as an id).
router.get("/mine", verifyToken, verifyTechnician, async (req, res) => {
  const { services } = getCollections();
  const result = await services
    .find({ technicianEmail: req.user.email })
    .sort({ createdAt: -1 })
    .toArray();
  res.json(result);
});

router.post("/", verifyToken, verifyTechnician, async (req, res) => {
  const { services } = getCollections();
  const { out, errors } = parseServiceInput(req.body);
  if (errors.length) return res.status(400).json({ message: errors[0], errors });

  const service = {
    ...out,
    technicianName: req.user.name,
    technicianEmail: req.user.email,
    approvalStatus: "pending",
    isAvailable: true,
    createdAt: new Date(),
  };

  const result = await services.insertOne(service);
  res.status(201).json({ _id: result.insertedId, ...service });
});

router.patch("/:id/availability", verifyToken, verifyTechnician, async (req, res) => {
  const { services } = getCollections();
  const _id = toObjectId(req.params.id);
  if (!_id) return res.status(400).json({ message: "Invalid service id" });
  if (typeof req.body.isAvailable !== "boolean") {
    return res.status(400).json({ message: "isAvailable must be true or false" });
  }

  const service = await services.findOne({ _id });
  if (!service) return res.status(404).json({ message: "Service not found" });
  if (service.technicianEmail !== req.user.email) {
    return res.status(403).json({ message: "Forbidden" });
  }

  await services.updateOne({ _id }, { $set: { isAvailable: req.body.isAvailable, updatedAt: new Date() } });
  res.json({ ...service, isAvailable: req.body.isAvailable });
});

router.patch("/:id", verifyToken, verifyTechnician, async (req, res) => {
  const { services } = getCollections();
  const _id = toObjectId(req.params.id);
  if (!_id) return res.status(400).json({ message: "Invalid service id" });

  const service = await services.findOne({ _id });
  if (!service) return res.status(404).json({ message: "Service not found" });
  if (service.technicianEmail !== req.user.email) {
    return res.status(403).json({ message: "Forbidden" });
  }

  const { out, errors } = parseServiceInput(req.body, { partial: true });
  if (errors.length) return res.status(400).json({ message: errors[0], errors });
  if (!Object.keys(out).length) {
    return res.status(400).json({ message: "Nothing to update" });
  }

  // Any edit sends the service back to admin moderation.
  const changes = { ...out, approvalStatus: "pending", updatedAt: new Date() };
  await services.updateOne({ _id }, { $set: changes });
  res.json({ ...service, ...changes });
});

router.delete("/:id", verifyToken, verifyTechnician, async (req, res) => {
  const { services } = getCollections();
  const _id = toObjectId(req.params.id);
  if (!_id) return res.status(400).json({ message: "Invalid service id" });

  const service = await services.findOne({ _id });
  if (!service) return res.status(404).json({ message: "Service not found" });
  if (service.technicianEmail !== req.user.email) {
    return res.status(403).json({ message: "Forbidden" });
  }

  await services.deleteOne({ _id });
  res.json({ message: "Service deleted", _id: req.params.id });
});

// Public: a single approved + available service with its technician summary.
router.get("/:id", async (req, res) => {
  const { services, users } = getCollections();
  const _id = toObjectId(req.params.id);
  if (!_id) return res.status(404).json({ message: "Service not found" });

  const service = await services.findOne({
    _id,
    approvalStatus: "approved",
    isAvailable: true,
  });
  if (!service) return res.status(404).json({ message: "Service not found" });

  const technician = await users.findOne(
    { email: service.technicianEmail },
    { projection: { name: 1, email: 1, image: 1, area: 1, bio: 1 } }
  );

  res.json({ ...service, technician: technician || null });
});

export { parseServiceInput };
export default router;

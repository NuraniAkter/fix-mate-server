import { Router } from "express";
import { getCollections } from "../db.js";
import { verifyToken } from "../middleware/auth.js";
import { cleanString, isHttpUrl } from "../utils/validate.js";

const router = Router();

// Any logged-in user updates their own profile. Email and role can never be
// changed here (role changes are admin-only).
router.patch("/profile", verifyToken, async (req, res) => {
  const { users } = getCollections();
  const body = req.body ?? {};
  const changes = {};
  const errors = [];

  if (body.name !== undefined) {
    const name = cleanString(body.name, { min: 2, max: 80 });
    if (!name) errors.push("Name must be 2-80 characters");
    else changes.name = name;
  }
  if (body.phone !== undefined) {
    const phone = cleanString(body.phone, { min: 0, max: 20 });
    if (phone === null) errors.push("Phone number is too long");
    else changes.phone = phone;
  }
  if (body.area !== undefined) {
    const area = cleanString(body.area, { min: 0, max: 120 });
    if (area === null) errors.push("Area is too long");
    else changes.area = area;
  }
  if (body.bio !== undefined) {
    const bio = cleanString(body.bio, { min: 0, max: 600 });
    if (bio === null) errors.push("Bio must be 600 characters or fewer");
    else changes.bio = bio;
  }
  if (body.image !== undefined) {
    const image = cleanString(body.image, { min: 0, max: 500 });
    if (image === null || (image !== "" && !isHttpUrl(image))) errors.push("Profile image URL is invalid");
    else changes.image = image;
  }

  if (errors.length) return res.status(400).json({ message: errors[0], errors });
  if (!Object.keys(changes).length) return res.status(400).json({ message: "Nothing to update" });

  const updated = await users.findOneAndUpdate(
    { _id: req.user._id },
    { $set: { ...changes, updatedAt: new Date() } },
    { returnDocument: "after" }
  );

  res.json(updated);
});

export default router;

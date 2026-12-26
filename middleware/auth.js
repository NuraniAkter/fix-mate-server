import { jwtVerify } from "jose";
import { getCollections, toObjectId } from "../db.js";

const getSecret = () => new TextEncoder().encode(process.env.JWT_SECRET || "");

// Verifies the Bearer JWT issued by the Next.js app, then loads the fresh user
// from MongoDB so role changes apply immediately and stale tokens are rejected.
export async function verifyToken(req, res, next) {
  try {
    const header = req.headers.authorization || "";
    const [scheme, token] = header.split(" ");
    if (scheme !== "Bearer" || !token) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    let payload;
    try {
      ({ payload } = await jwtVerify(token, getSecret()));
    } catch {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const userId = toObjectId(payload.sub);
    if (!userId) return res.status(401).json({ message: "Unauthorized" });

    const { users } = getCollections();
    const user = await users.findOne({ _id: userId });
    if (!user) return res.status(401).json({ message: "Unauthorized" });

    req.user = user;
    next();
  } catch (err) {
    next(err);
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: "Unauthorized" });
    if (req.user.role !== role) return res.status(403).json({ message: "Forbidden" });
    next();
  };
}

export const verifyCustomer = requireRole("customer");
export const verifyTechnician = requireRole("technician");
export const verifyAdmin = requireRole("admin");

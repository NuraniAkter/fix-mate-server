import "dotenv/config";
import { MongoClient, ObjectId } from "mongodb";

const client = new MongoClient(process.env.MONGODB_URI);
const DB_NAME = process.env.DB_NAME || "fixmate";

let db;
let connected = false;
let connecting;

export async function connectToMongoDB() {
  if (connected) return db;
  // Serverless instances can handle concurrent requests before the first connect finishes.
  if (!connecting) {
    connecting = client
      .connect()
      .then(() => {
        db = client.db(DB_NAME);
        connected = true;
        console.log(`Connected to MongoDB (database: ${DB_NAME})`);
        return db;
      })
      .finally(() => {
        connecting = null;
      });
  }
  return connecting;
}

export function getDb() {
  if (!db) throw new Error("MongoDB is not connected yet");
  return db;
}

export function getCollections() {
  const database = getDb();
  return {
    users: database.collection("user"),
    services: database.collection("services"),
    bookings: database.collection("bookings"),
    payments: database.collection("payments"),
    sessions: database.collection("session"),
    accounts: database.collection("account"),
  };
}

export function toObjectId(id) {
  if (typeof id !== "string" || !/^[a-f\d]{24}$/i.test(id)) return null;
  return new ObjectId(id);
}

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export { client, DB_NAME, ObjectId };

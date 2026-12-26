import "dotenv/config";
import Stripe from "stripe";

if (!process.env.STRIPE_SECRET_KEY) {
  console.warn("STRIPE_SECRET_KEY is missing - payments will not work");
}

export const stripe = new Stripe(process.env.STRIPE_SECRET_KEY || "sk_test_missing");

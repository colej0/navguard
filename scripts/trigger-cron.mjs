#!/usr/bin/env node
import { createHmac } from "node:crypto";

const kind = process.argv[2] === "menus" ? "menus" : "daily";
const base = process.env.SHOPIFY_APP_URL || "http://localhost:3000";
const secret = process.env.CRON_SECRET;
if (!secret) {
  console.error("CRON_SECRET is required");
  process.exit(1);
}

const timestamp = Date.now();
const signature = createHmac("sha256", secret)
  .update(String(timestamp))
  .digest("hex");

const response = await fetch(`${base.replace(/\/$/, "")}/internal/cron/${kind}`, {
  method: "POST",
  headers: {
    "x-navguard-cron-timestamp": String(timestamp),
    "x-navguard-cron-signature": signature,
  },
});

console.log(response.status, await response.text());
if (!response.ok) process.exit(1);

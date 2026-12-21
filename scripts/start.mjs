#!/usr/bin/env node
/**
 * Production/local start:
 * - persist SQLite under a writable data directory when DATABASE_URL is unset
 * - align Prisma provider with DATABASE_URL
 * - apply migrations (SQLite) or db push (Postgres)
 * - bind the React Router server on 0.0.0.0 so Shopify can reach it
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isPostgresUrl } from "./prisma-provider.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function writableDir(dir) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (!process.env.DATABASE_URL) {
  const dataDir =
    process.env.NAVGUARD_DATA_DIR ||
    (writableDir("/data") ? "/data" : path.join(root, "data"));
  fs.mkdirSync(dataDir, { recursive: true });
  process.env.DATABASE_URL = `file:${path.join(dataDir, "navguard.sqlite")}`;
  console.log(`DATABASE_URL defaulted to ${process.env.DATABASE_URL}`);
}

if (process.env.DATABASE_URL.startsWith("file:")) {
  const filePath = process.env.DATABASE_URL.slice("file:".length);
  const sqlitePath = path.isAbsolute(filePath)
    ? filePath
    : path.resolve(root, "prisma", filePath.replace(/^\.\//, ""));
  fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
}

if (!process.env.SHOPIFY_API_SECRET) {
  console.error(
    "SHOPIFY_API_SECRET is required. Set it from the Shopify Dev Dashboard client secret.",
  );
  process.exit(1);
}

if (!process.env.SHOPIFY_APP_URL) {
  console.warn(
    "SHOPIFY_APP_URL is unset. OAuth callbacks will not match Shopify until it is set to the public app URL.",
  );
}

run("node", ["scripts/prisma-provider.mjs"]);
run("npx", ["prisma", "generate"]);

if (isPostgresUrl(process.env.DATABASE_URL)) {
  // Checked-in migrations are SQLite SQL. Postgres hosts, including Render's
  // postgres:// and postgresql:// URLs, use schema push after the provider
  // has been switched to postgresql.
  run("npx", ["prisma", "db", "push", "--skip-generate"]);
} else {
  run("npx", ["prisma", "migrate", "deploy"]);
}

process.env.HOST = process.env.HOST || "0.0.0.0";
process.env.NODE_ENV = process.env.NODE_ENV || "production";

const child = spawn(
  "npx",
  ["react-router-serve", "./build/server/index.js"],
  {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  },
);

child.on("exit", (code) => process.exit(code ?? 1));

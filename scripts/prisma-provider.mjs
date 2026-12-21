#!/usr/bin/env node
/**
 * Prisma requires a static datasource provider. This script rewrites
 * prisma/schema.prisma so local/dev uses SQLite and production uses Postgres.
 *
 * Postgres URLs from Render and other hosts use either postgres:// or
 * postgresql://. Both must select the postgresql provider before generate
 * or db push.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const schemaPath = path.join(root, "prisma", "schema.prisma");

export function isPostgresUrl(url = "") {
  return /^(postgres(ql)?|prisma\+postgres):\/\//i.test(String(url).trim());
}

export function prismaProviderFor(url = process.env.DATABASE_URL || "file:./dev.sqlite") {
  return isPostgresUrl(url) ? "postgresql" : "sqlite";
}

export function syncPrismaProvider(url = process.env.DATABASE_URL || "file:./dev.sqlite") {
  const provider = prismaProviderFor(url);
  const schema = fs.readFileSync(schemaPath, "utf8");
  const next = schema.replace(
    /provider\s*=\s*"(sqlite|postgresql)"/,
    `provider = "${provider}"`,
  );

  if (next !== schema) {
    fs.writeFileSync(schemaPath, next);
    console.log(`Prisma datasource provider set to ${provider}`);
  } else {
    console.log(`Prisma datasource provider already ${provider}`);
  }

  return provider;
}

const invokedDirectly =
  process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  syncPrismaProvider();
}

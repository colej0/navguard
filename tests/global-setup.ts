import { execSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

export default function setup() {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  execSync(
    "node scripts/prisma-provider.mjs && npx prisma generate && npx prisma db push --skip-generate",
    {
      stdio: "inherit",
      env: { ...process.env, DATABASE_URL: "file:./test.sqlite" },
      cwd: root,
    },
  );
}

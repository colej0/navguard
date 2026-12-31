import type { Prisma } from "@prisma/client";
import prisma from "../db.server";
import {
  defaultAlertSettings,
  isPlanId,
  type PlanLimitError,
} from "../lib/plans";
import type { AlertSettings, PlanId } from "../lib/types";

export async function ensureShop(shopDomain: string) {
  return prisma.shop.upsert({
    where: { shopDomain },
    update: { uninstalledAt: null },
    create: {
      shopDomain,
      plan: "FREE",
      alertSettingsJson: JSON.stringify(defaultAlertSettings()),
    },
  });
}

export async function markShopUninstalled(shopDomain: string) {
  await prisma.shop.updateMany({
    where: { shopDomain },
    data: { uninstalledAt: new Date() },
  });
  await prisma.session.deleteMany({ where: { shop: shopDomain } });
}

async function deleteShopData(db: Prisma.TransactionClient, shopDomain: string) {
  await db.pendingWebhook.deleteMany({ where: { shopDomain } });
  await db.changeEvent.deleteMany({ where: { shopDomain } });
  await db.restoreLog.deleteMany({ where: { shopDomain } });
  await db.resourceVersion.deleteMany({ where: { shopDomain } });
  await db.snapshot.deleteMany({ where: { shopDomain } });
  await db.shop.deleteMany({ where: { shopDomain } });
  await db.session.deleteMany({ where: { shop: shopDomain } });
}

export async function redactShop(shopDomain: string) {
  await deleteShopData(prisma, shopDomain);
}

const UNINSTALLED_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;

export async function purgeUninstalledShops(now = new Date()) {
  const cutoff = new Date(now.getTime() - UNINSTALLED_RETENTION_MS);
  const expired = { lt: cutoff };
  const shops = await prisma.shop.findMany({
    where: { uninstalledAt: expired },
    select: { id: true, shopDomain: true },
  });

  let deleted = 0;
  const failed: string[] = [];
  for (const shop of shops) {
    try {
      const removed = await prisma.$transaction(async (tx) => {
        // Recheck and lock the shop so a reinstall or another cron run wins safely.
        const claimed = await tx.shop.deleteMany({
          where: { id: shop.id, uninstalledAt: expired },
        });
        if (claimed.count === 0) return false;
        await deleteShopData(tx, shop.shopDomain);
        return true;
      });
      if (removed) deleted += 1;
    } catch (error) {
      console.error("[navguard] failed to purge uninstalled shop", shop.id, error);
      failed.push(shop.id);
    }
  }

  if (failed.length > 0) {
    throw new Error("Failed to purge " + failed.length + " uninstalled shop(s)");
  }
  return { deleted };
}

export function parseAlertSettings(json: string | null | undefined): AlertSettings {
  const defaults = defaultAlertSettings();
  if (!json) return defaults;
  try {
    return { ...defaults, ...JSON.parse(json) };
  } catch {
    return defaults;
  }
}

export function shopPlan(plan: string | null | undefined): PlanId {
  if (process.env.PLAN_OVERRIDE && isPlanId(process.env.PLAN_OVERRIDE)) {
    return process.env.PLAN_OVERRIDE;
  }
  return isPlanId(plan) ? plan : "FREE";
}

export function isPlanLimitError(error: unknown): error is PlanLimitError {
  return Boolean(error && typeof error === "object" && (error as PlanLimitError).name === "PlanLimitError");
}

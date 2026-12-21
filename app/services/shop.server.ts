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

export async function redactShop(shopDomain: string) {
  await prisma.pendingWebhook.deleteMany({ where: { shopDomain } });
  await prisma.changeEvent.deleteMany({ where: { shopDomain } });
  await prisma.restoreLog.deleteMany({ where: { shopDomain } });
  await prisma.resourceVersion.deleteMany({ where: { shopDomain } });
  await prisma.snapshot.deleteMany({ where: { shopDomain } });
  await prisma.shop.deleteMany({ where: { shopDomain } });
  await prisma.session.deleteMany({ where: { shop: shopDomain } });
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

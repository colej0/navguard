import prisma from "../db.server";
import { getPlanLimits } from "../lib/plans";
import { verifyCronSignature } from "../lib/hmac";
import { unauthenticated } from "../shopify.server";
import { takeSnapshot } from "./snapshot.server";
import { processDueWebhooks } from "./webhooks.server";
import { purgeUninstalledShops, shopPlan } from "./shop.server";
import type { GraphqlClient } from "../lib/types";

export function assertCronRequest(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  const timestamp = request.headers.get("x-navguard-cron-timestamp");
  const signature = request.headers.get("x-navguard-cron-signature");
  if (!verifyCronSignature({ secret, timestamp, signature })) {
    throw new Response("Unauthorized", { status: 401 });
  }
}

async function adminForShop(shopDomain: string): Promise<GraphqlClient | null> {
  try {
    const { admin } = await unauthenticated.admin(shopDomain);
    return admin as unknown as GraphqlClient;
  } catch (error) {
    console.error(`No offline session for ${shopDomain}`, error);
    return null;
  }
}

export async function runDailySnapshots() {
  await processDueWebhooks(adminForShop);

  const shops = await prisma.shop.findMany({
    where: { uninstalledAt: null },
  });

  const results: Array<{ shop: string; ok: boolean; error?: string }> = [];

  for (const shop of shops) {
    const plan = shopPlan(shop.plan);
    if (!getPlanLimits(plan).automatedSnapshots) {
      results.push({ shop: shop.shopDomain, ok: true });
      continue;
    }
    const admin = await adminForShop(shop.shopDomain);
    if (!admin) {
      results.push({
        shop: shop.shopDomain,
        ok: false,
        error: "missing session",
      });
      continue;
    }
    try {
      await takeSnapshot({
        admin,
        shopDomain: shop.shopDomain,
        trigger: "DAILY",
        plan,
      });
      results.push({ shop: shop.shopDomain, ok: true });
    } catch (error) {
      results.push({
        shop: shop.shopDomain,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return results;
}

export async function runMenuPoll() {
  await processDueWebhooks(adminForShop);

  const shops = await prisma.shop.findMany({
    where: { uninstalledAt: null },
  });

  const results: Array<{ shop: string; ok: boolean; error?: string }> = [];

  for (const shop of shops) {
    const plan = shopPlan(shop.plan);
    if (!getPlanLimits(plan).webhookSnapshots) {
      results.push({ shop: shop.shopDomain, ok: true });
      continue;
    }
    const admin = await adminForShop(shop.shopDomain);
    if (!admin) {
      results.push({
        shop: shop.shopDomain,
        ok: false,
        error: "missing session",
      });
      continue;
    }
    try {
      await takeSnapshot({
        admin,
        shopDomain: shop.shopDomain,
        trigger: "MENU_POLL",
        plan,
      });
      await prisma.shop.update({
        where: { shopDomain: shop.shopDomain },
        data: { lastMenuPollAt: new Date() },
      });
      results.push({ shop: shop.shopDomain, ok: true });
    } catch (error) {
      results.push({
        shop: shop.shopDomain,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return results;
}

export async function runDailyCron() {
  let purgeError: unknown;
  let purgeFailed = false;
  try {
    await purgeUninstalledShops();
  } catch (error) {
    purgeFailed = true;
    purgeError = error;
    console.error("[navguard] uninstalled shop purge failed", error);
  }
  const results = await runDailySnapshots();
  if (purgeFailed) throw purgeError;
  return results;
}

import type { ActionFunctionArgs } from "react-router";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../app/shopify.server", () => ({
  unauthenticated: { admin: vi.fn().mockRejectedValue(new Error("offline")) },
}));

import prisma from "../app/db.server";
import { createHmac } from "node:crypto";
import { action as dailyCron } from "../app/routes/internal.cron.daily";
import { ensureShop, purgeUninstalledShops } from "../app/services/shop.server";
import { handleUninstall } from "../app/services/webhooks.server";

const DAY = 24 * 60 * 60 * 1000;

async function clear() {
  await prisma.pendingWebhook.deleteMany();
  await prisma.changeEvent.deleteMany();
  await prisma.restoreLog.deleteMany();
  await prisma.resourceVersion.deleteMany();
  await prisma.snapshot.deleteMany();
  await prisma.shop.deleteMany();
  await prisma.session.deleteMany();
}

async function seed(shopDomain: string) {
  await ensureShop(shopDomain);
  const snapshot = await prisma.snapshot.create({
    data: { shopDomain, trigger: "MANUAL", summaryJson: "{}" },
  });
  await prisma.resourceVersion.create({
    data: {
      shopDomain,
      snapshotId: snapshot.id,
      resourceType: "MENU",
      shopifyId: "1",
      contentHash: "hash",
      payloadJson: "{}",
    },
  });
  await prisma.changeEvent.create({
    data: {
      shopDomain,
      resourceType: "MENU",
      shopifyId: "1",
      changeType: "UPDATED",
      diffJson: "{}",
      severity: "LOW",
    },
  });
  await prisma.restoreLog.create({
    data: {
      shopDomain,
      resourceType: "MENU",
      shopifyId: "1",
      snapshotId: snapshot.id,
      status: "SUCCESS",
      detailJson: "{}",
    },
  });
}

async function addSession(shop: string) {
  await prisma.session.create({
    data: { id: "session-" + shop, shop, state: "state", isOnline: false, accessToken: "token" },
  });
}

async function uninstall(shopDomain: string, daysAgo: number) {
  await handleUninstall(shopDomain);
  await prisma.shop.update({
    where: { shopDomain },
    data: { uninstalledAt: new Date(Date.now() - daysAgo * DAY) },
  });
}

async function counts(shopDomain: string) {
  const where = { shopDomain };
  return {
    shops: await prisma.shop.count({ where }),
    snapshots: await prisma.snapshot.count({ where }),
    resources: await prisma.resourceVersion.count({ where }),
    changes: await prisma.changeEvent.count({ where }),
    restores: await prisma.restoreLog.count({ where }),
    pending: await prisma.pendingWebhook.count({ where }),
    sessions: await prisma.session.count({ where: { shop: shopDomain } }),
  };
}

const empty = { shops: 0, snapshots: 0, resources: 0, changes: 0, restores: 0, pending: 0, sessions: 0 };
const present = { shops: 1, snapshots: 1, resources: 1, changes: 1, restores: 1, pending: 0, sessions: 1 };

async function runCron() {
  const timestamp = String(Date.now());
  const signature = createHmac("sha256", process.env.CRON_SECRET!)
    .update(timestamp)
    .digest("hex");
  const request = new Request("http://localhost/internal/cron/daily", {
    method: "POST",
    headers: {
      "x-navguard-cron-timestamp": timestamp,
      "x-navguard-cron-signature": signature,
    },
  });
  return dailyCron({ request, params: {}, context: {} } as ActionFunctionArgs);
}

describe("purge uninstalled shops", () => {
  beforeEach(clear);
  afterAll(async () => {
    await clear();
    await prisma.$disconnect();
  });

  it("purges all data for a shop uninstalled more than 30 days ago and is idempotent", async () => {
    const shop = "expired.myshopify.com";
    const installed = "installed.myshopify.com";
    await seed(shop);
    await seed(installed);
    await addSession(installed);
    await uninstall(shop, 31);
    // Leftover records from before or shortly after uninstall must also be removed.
    await addSession(shop);
    await prisma.pendingWebhook.create({
      data: {
        shopDomain: shop,
        resourceType: "COLLECTION",
        shopifyId: "1",
        topic: "collections/update",
        payloadJson: "{}",
        processAfter: new Date(Date.now() - 1000),
      },
    });

    const response = await runCron();
    expect(response.status).toBe(200);
    expect(await counts(shop)).toEqual(empty);
    expect(await counts(installed)).toEqual(present);

    expect(await purgeUninstalledShops()).toEqual({ deleted: 0 });
    expect((await runCron()).status).toBe(200);
    expect(await counts(shop)).toEqual(empty);
    expect(await counts(installed)).toEqual(present);
  });

  it("keeps data for a recent uninstall", async () => {
    const shop = "recent.myshopify.com";
    await seed(shop);
    await uninstall(shop, 29);
    await addSession(shop);

    expect((await runCron()).status).toBe(200);
    expect(await counts(shop)).toEqual(present);
    const row = await prisma.shop.findUniqueOrThrow({ where: { shopDomain: shop } });
    expect(row.uninstalledAt).not.toBeNull();
  });

  it("keeps shops at exactly 30 days", async () => {
    const shop = "boundary.myshopify.com";
    await seed(shop);
    await addSession(shop);
    const uninstalledAt = new Date("2026-01-01T00:00:00Z");
    await prisma.shop.update({ where: { shopDomain: shop }, data: { uninstalledAt } });

    expect(await purgeUninstalledShops(new Date(uninstalledAt.getTime() + 30 * DAY))).toEqual({ deleted: 0 });
    expect(await counts(shop)).toEqual(present);
    expect(await purgeUninstalledShops(new Date(uninstalledAt.getTime() + 30 * DAY + 1))).toEqual({ deleted: 1 });
  });

  it("skips a shop that has reinstalled", async () => {
    const shop = "reinstalled.myshopify.com";
    await seed(shop);
    await uninstall(shop, 31);
    await ensureShop(shop);
    await addSession(shop);

    expect((await runCron()).status).toBe(200);
    expect(await counts(shop)).toEqual(present);
    const row = await prisma.shop.findUniqueOrThrow({ where: { shopDomain: shop } });
    expect(row.uninstalledAt).toBeNull();
  });

  it("skips a shop that reinstalls after the purge selects it", async () => {
    const shop = "race.myshopify.com";
    await seed(shop);
    await uninstall(shop, 31);
    await addSession(shop);

    const original = prisma.$transaction.bind(prisma);
    const spy = vi.spyOn(prisma, "$transaction").mockImplementationOnce((async (fn: Parameters<typeof prisma.$transaction>[0]) => {
      await ensureShop(shop);
      if (Array.isArray(fn)) throw new Error("Expected an interactive transaction");
      return original(fn);
    }) as typeof prisma.$transaction);
    try {
      expect(await purgeUninstalledShops()).toEqual({ deleted: 0 });
    } finally {
      spy.mockRestore();
    }
    expect(await counts(shop)).toEqual(present);
  });

  it("does not treat queued webhook processing as a reinstall", async () => {
    const shop = "queued.myshopify.com";
    await seed(shop);
    await uninstall(shop, 10);
    await prisma.pendingWebhook.create({
      data: {
        shopDomain: shop,
        resourceType: "COLLECTION",
        shopifyId: "1",
        topic: "collections/update",
        payloadJson: "{}",
        processAfter: new Date(Date.now() - 1000),
      },
    });

    expect((await runCron()).status).toBe(200);
    const row = await prisma.shop.findUniqueOrThrow({ where: { shopDomain: shop } });
    expect(row.uninstalledAt).not.toBeNull();
    expect(await prisma.pendingWebhook.count({ where: { shopDomain: shop } })).toBe(0);
  });
});

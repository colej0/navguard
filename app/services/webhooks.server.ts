import prisma from "../db.server";
import { getPlanLimits } from "../lib/plans";
import type { GraphqlClient, ResourceType } from "../lib/types";
import { takeSnapshot } from "./snapshot.server";
import {
  markShopUninstalled,
  redactShop,
  shopPlan,
} from "./shop.server";

const DEBOUNCE_MS = 8000;

export function classifyWebhookTopic(topic: string): {
  kind:
    | "uninstall"
    | "scopes"
    | "subscription"
    | "collection"
    | "menu"
    | "compliance"
    | "unknown";
  changeType?: "CREATED" | "UPDATED" | "DELETED";
  resourceType?: ResourceType;
} {
  const raw = topic.toLowerCase();
  const normalized = raw.replace(/_/g, "/");
  if (normalized === "app/uninstalled") return { kind: "uninstall" };
  if (normalized === "app/scopes/update" || raw === "app/scopes_update") {
    return { kind: "scopes" };
  }
  if (
    normalized === "app/subscriptions/update" ||
    raw === "app_subscriptions/update"
  ) {
    return { kind: "subscription" };
  }
  if (normalized.startsWith("collections/")) {
    return {
      kind: "collection",
      resourceType: "COLLECTION",
      changeType: normalized.endsWith("/create")
        ? "CREATED"
        : normalized.endsWith("/delete")
          ? "DELETED"
          : "UPDATED",
    };
  }
  if (normalized.startsWith("menus/")) {
    return {
      kind: "menu",
      resourceType: "MENU",
      changeType: normalized.endsWith("/create")
        ? "CREATED"
        : normalized.endsWith("/delete")
          ? "DELETED"
          : "UPDATED",
    };
  }
  if (
    raw === "customers/data_request" ||
    raw === "customers/redact" ||
    raw === "shop/redact" ||
    normalized === "customers/data/request" ||
    normalized === "customers/redact" ||
    normalized === "shop/redact"
  ) {
    return { kind: "compliance" };
  }
  return { kind: "unknown" };
}

export async function handleComplianceWebhook(topic: string, shopDomain: string) {
  const normalized = topic.toLowerCase();
  if (normalized === "customers/data_request" || normalized === "customers/redact") {
    // NavGuard stores no customer personal data.
    return { ok: true, storedCustomerData: false };
  }
  if (normalized === "shop/redact") {
    await redactShop(shopDomain);
    return { ok: true, redacted: true };
  }
  return { ok: false };
}

export async function handleUninstall(shopDomain: string) {
  await markShopUninstalled(shopDomain);
}

export async function enqueueResourceWebhook(options: {
  shopDomain: string;
  topic: string;
  payload: Record<string, unknown>;
}) {
  const classified = classifyWebhookTopic(options.topic);
  if (!classified.resourceType) return;

  const shopifyId = String(
    options.payload.admin_graphql_api_id ||
      options.payload.id ||
      `${classified.resourceType}:${options.topic}`,
  );

  await prisma.pendingWebhook.upsert({
    where: {
      shopDomain_resourceType_shopifyId: {
        shopDomain: options.shopDomain,
        resourceType: classified.resourceType,
        shopifyId,
      },
    },
    update: {
      topic: options.topic,
      payloadJson: JSON.stringify(options.payload),
      processAfter: new Date(Date.now() + DEBOUNCE_MS),
    },
    create: {
      shopDomain: options.shopDomain,
      resourceType: classified.resourceType,
      shopifyId,
      topic: options.topic,
      payloadJson: JSON.stringify(options.payload),
      processAfter: new Date(Date.now() + DEBOUNCE_MS),
    },
  });
}

export async function processDueWebhooks(
  getAdmin: (shopDomain: string) => Promise<GraphqlClient | null>,
) {
  const due = await prisma.pendingWebhook.findMany({
    where: { processAfter: { lte: new Date() } },
    take: 50,
  });

  const shops = new Set(due.map((row) => row.shopDomain));
  for (const shopDomain of shops) {
    // Background processing must not mark an uninstalled or deleted shop as installed.
    const shop = await prisma.shop.findUnique({ where: { shopDomain } });
    if (!shop || shop.uninstalledAt) {
      await prisma.pendingWebhook.deleteMany({ where: { shopDomain } });
      continue;
    }
    const plan = shopPlan(shop.plan);
    if (!getPlanLimits(plan).webhookSnapshots) {
      await prisma.pendingWebhook.deleteMany({ where: { shopDomain } });
      continue;
    }
    const admin = await getAdmin(shopDomain);
    if (!admin) continue;
    await takeSnapshot({
      admin,
      shopDomain,
      trigger: "WEBHOOK",
      plan,
    });
    await prisma.pendingWebhook.deleteMany({ where: { shopDomain } });
  }
}

export async function handleResourceWebhook(options: {
  shopDomain: string;
  topic: string;
  payload: Record<string, unknown>;
  admin?: GraphqlClient | null;
}) {
  await enqueueResourceWebhook(options);

  // Process immediately in tests or when debounce window already elapsed.
  if (options.admin) {
    const pending = await prisma.pendingWebhook.findFirst({
      where: { shopDomain: options.shopDomain },
    });
    if (pending && pending.processAfter.getTime() <= Date.now() + DEBOUNCE_MS) {
      // Leave queued; caller/cron flushes. For delete events, snapshot now if admin present.
      const classified = classifyWebhookTopic(options.topic);
      if (classified.changeType === "DELETED") {
        const shop = await prisma.shop.findUnique({
          where: { shopDomain: options.shopDomain },
        });
        if (!shop || shop.uninstalledAt) {
          await prisma.pendingWebhook.deleteMany({
            where: { shopDomain: options.shopDomain },
          });
          return;
        }
        const plan = shopPlan(shop.plan);
        if (getPlanLimits(plan).webhookSnapshots) {
          await takeSnapshot({
            admin: options.admin,
            shopDomain: options.shopDomain,
            trigger: "WEBHOOK",
            plan,
          });
          await prisma.pendingWebhook.deleteMany({
            where: { shopDomain: options.shopDomain },
          });
        }
      }
    }
  }
}

import { afterAll, beforeEach, describe, expect, it } from "vitest";
import prisma from "../app/db.server";
import {
  classifyWebhookTopic,
  handleComplianceWebhook,
  handleUninstall,
} from "../app/services/webhooks.server";
import { ensureShop } from "../app/services/shop.server";
import { verifyShopifyHmac, signShopifyHmac } from "../app/lib/hmac";

const SHOP = "navguard-test.myshopify.com";

describe("webhook handler logic", () => {
  beforeEach(async () => {
    await prisma.pendingWebhook.deleteMany();
    await prisma.changeEvent.deleteMany();
    await prisma.restoreLog.deleteMany();
    await prisma.resourceVersion.deleteMany();
    await prisma.snapshot.deleteMany();
    await prisma.shop.deleteMany();
    await prisma.session.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("classifies collection, menu, and compliance topics", () => {
    expect(classifyWebhookTopic("COLLECTIONS_DELETE")).toMatchObject({
      kind: "collection",
      changeType: "DELETED",
    });
    expect(classifyWebhookTopic("collections/update").kind).toBe("collection");
    expect(classifyWebhookTopic("menus/create")).toMatchObject({
      kind: "menu",
      changeType: "CREATED",
    });
    expect(classifyWebhookTopic("customers/data_request").kind).toBe(
      "compliance",
    );
    expect(classifyWebhookTopic("shop/redact").kind).toBe("compliance");
  });

  it("rejects webhook handling when HMAC is invalid", () => {
    const body = JSON.stringify({ shop_domain: SHOP });
    expect(verifyShopifyHmac(body, "nope", "test-secret")).toBe(false);
    expect(
      verifyShopifyHmac(body, signShopifyHmac(body, "test-secret"), "test-secret"),
    ).toBe(true);
  });

  it("acknowledges customer compliance webhooks without storing customer data", async () => {
    await ensureShop(SHOP);
    const dataRequest = await handleComplianceWebhook(
      "customers/data_request",
      SHOP,
    );
    const redact = await handleComplianceWebhook("customers/redact", SHOP);
    expect(dataRequest).toEqual({ ok: true, storedCustomerData: false });
    expect(redact).toEqual({ ok: true, storedCustomerData: false });
    expect(await prisma.shop.count()).toBe(1);
  });

  it("marks a shop uninstalled and later deletes all shop data on shop/redact", async () => {
    await ensureShop(SHOP);
    await prisma.snapshot.create({
      data: {
        shopDomain: SHOP,
        trigger: "MANUAL",
        summaryJson: "{}",
      },
    });

    await handleUninstall(SHOP);
    const shop = await prisma.shop.findUnique({ where: { shopDomain: SHOP } });
    expect(shop?.uninstalledAt).toBeTruthy();

    await handleComplianceWebhook("shop/redact", SHOP);
    expect(await prisma.shop.count()).toBe(0);
    expect(await prisma.snapshot.count()).toBe(0);
  });
});

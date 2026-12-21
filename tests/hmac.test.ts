import { describe, expect, it } from "vitest";
import {
  signCronTimestamp,
  signShopifyHmac,
  verifyCronSignature,
  verifyShopifyHmac,
} from "../app/lib/hmac";

describe("webhook HMAC", () => {
  const secret = "test-secret";
  const body = JSON.stringify({ id: 1, title: "Best Sellers" });

  it("accepts a valid Shopify HMAC", () => {
    const hmac = signShopifyHmac(body, secret);
    expect(verifyShopifyHmac(body, hmac, secret)).toBe(true);
  });

  it("rejects a tampered body or missing header", () => {
    const hmac = signShopifyHmac(body, secret);
    expect(verifyShopifyHmac(body + "x", hmac, secret)).toBe(false);
    expect(verifyShopifyHmac(body, null, secret)).toBe(false);
    expect(verifyShopifyHmac(body, hmac, "other-secret")).toBe(false);
  });

  it("accepts a fresh cron signature and rejects stale ones", () => {
    const timestamp = Date.now();
    const signature = signCronTimestamp("cron-secret", timestamp);
    expect(
      verifyCronSignature({
        secret: "cron-secret",
        timestamp: String(timestamp),
        signature,
      }),
    ).toBe(true);
    expect(
      verifyCronSignature({
        secret: "cron-secret",
        timestamp: String(timestamp - 10 * 60 * 1000),
        signature: signCronTimestamp("cron-secret", timestamp - 10 * 60 * 1000),
      }),
    ).toBe(false);
  });
});

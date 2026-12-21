import { describe, expect, it } from "vitest";
import {
  applyResourceCaps,
  assertExportAllowed,
  assertRestoreAllowed,
  getPlanLimits,
  managedPricingUrl,
  resolvePlanFromSubscriptions,
} from "../app/lib/plans";

describe("plan-limit enforcement", () => {
  it("maps Shopify subscription names onto NavGuard plans", () => {
    expect(resolvePlanFromSubscriptions([])).toBe("FREE");
    expect(
      resolvePlanFromSubscriptions([{ name: "Guard", status: "ACTIVE" }]),
    ).toBe("GUARD");
    expect(
      resolvePlanFromSubscriptions([
        { name: "Guard Pro", status: "ACTIVE" },
        { name: "Guard", status: "CANCELLED" },
      ]),
    ).toBe("GUARD_PRO");
  });

  it("caps Free snapshots and blocks restore/export", () => {
    const free = getPlanLimits("FREE");
    expect(free.maxCollections).toBe(25);
    expect(free.maxMenus).toBe(5);
    expect(free.snapshotsRetained).toBe(1);
    expect(applyResourceCaps([1, 2, 3], 2)).toEqual({
      items: [1, 2],
      truncated: true,
    });
    expect(() => assertRestoreAllowed("FREE")).toThrow(/restore/i);
    expect(() => assertExportAllowed("GUARD")).toThrow(/Guard Pro/);
    expect(() => assertRestoreAllowed("GUARD")).not.toThrow();
    expect(() => assertExportAllowed("GUARD_PRO")).not.toThrow();
  });

  it("builds the Shopify App Pricing plan selection URL", () => {
    expect(managedPricingUrl("demo.myshopify.com", "navguard")).toBe(
      "https://admin.shopify.com/store/demo/charges/navguard/pricing_plans",
    );
  });
});

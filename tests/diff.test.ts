import { describe, expect, it } from "vitest";
import { diffSnapshots, shouldSendAlert } from "../app/lib/diff";
import {
  normalizeCollection,
  normalizeMenu,
  toNormalizedResource,
} from "../app/lib/normalize";

const collection = (title: string, productIds: string[]) =>
  toNormalizedResource(
    "COLLECTION",
    normalizeCollection({
      id: "gid://shopify/Collection/1",
      handle: "best-sellers",
      title,
      sortOrder: "MANUAL",
      productIds,
      sources: [],
    }),
  );

const menu = (titles: string[]) =>
  toNormalizedResource(
    "MENU",
    normalizeMenu({
      id: "gid://shopify/Menu/1",
      handle: "main-menu",
      title: "Main menu",
      items: titles.map((title, index) => ({
        id: String(index),
        title,
        type: "HTTP",
        url: `/${title.toLowerCase()}`,
        items: [],
      })),
    }),
  );

describe("diff calculation", () => {
  it("detects added, removed, and changed resources", () => {
    const before = [
      collection("Best Sellers", ["p1", "p2"]),
      menu(["Home", "Shop", "Sale", "About"]),
    ];
    const after = [
      collection("Best Sellers 2026", ["p2", "p1"]),
      toNormalizedResource(
        "REDIRECT",
        {
          id: "gid://shopify/UrlRedirect/1",
          path: "/old",
          target: "/new",
        },
      ),
    ];

    const diff = diffSnapshots(before, after);
    expect(diff.removed).toHaveLength(1);
    expect(diff.removed[0].summary).toContain("deleted");
    expect(diff.added).toHaveLength(1);
    expect(diff.changed).toHaveLength(1);
    expect(diff.changed[0].fields.some((field) => field.path === "title")).toBe(
      true,
    );
    expect(
      diff.changed[0].fields.some((field) => field.path === "productIds"),
    ).toBe(true);
  });

  it("summarizes lost menu links and flags high severity", () => {
    const before = [menu(["Home", "Shop", "Sale", "About", "Contact"])];
    const after = [menu(["Home"])];
    const diff = diffSnapshots(before, after);
    expect(diff.changed[0].summary).toMatch(/lost \d+ links/);
    expect(diff.changed[0].severity).toBe("HIGH");
    expect(
      shouldSendAlert({
        diff: diff.changed[0],
        notifyOnDelete: true,
        menuItemThreshold: 3,
        collectionChangePercent: 20,
        before: before[0],
        after: after[0],
      }),
    ).toBe(true);
  });

  it("treats identical hashes as unchanged", () => {
    const snapshot = [collection("Best Sellers", ["p1"])];
    const diff = diffSnapshots(snapshot, snapshot);
    expect(diff.unchangedCount).toBe(1);
    expect(diff.changed).toHaveLength(0);
  });
});

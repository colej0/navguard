import { describe, expect, it } from "vitest";
import {
  normalizeCollection,
  normalizeMenu,
  normalizeRedirect,
  toNormalizedResource,
  countMenuItems,
} from "../app/lib/normalize";

describe("snapshot normalization", () => {
  it("normalizes a smart collection with sources, rules, and product order", () => {
    const payload = normalizeCollection({
      id: "gid://shopify/Collection/1",
      handle: "best-sellers",
      title: "Best Sellers",
      descriptionHtml: "<p>Top products</p>",
      sortOrder: "MANUAL",
      templateSuffix: null,
      seo: { title: "Best", description: "Sellers" },
      image: { url: "https://cdn.example/image.png", altText: "Hero" },
      ruleSet: {
        appliedDisjunctively: false,
        rules: [{ column: "TAG", relation: "EQUALS", condition: "sale" }],
      },
      sources: [
        {
          __typename: "CollectionConditionsSource",
          id: "gid://shopify/CollectionConditionsSource/9",
          title: "Sale tag",
          targetType: "PRODUCTS",
          inclusion: {
            matchType: "ALL",
            conditions: [
              {
                __typename: "CollectionSourceInclusionConditionProductTag",
                relation: "TAGGED_WITH",
                values: ["sale"],
                matchType: "ANY",
              },
            ],
            selections: {
              nodes: [{ product: { id: "gid://shopify/Product/2" } }],
            },
          },
        },
      ],
      products: {
        nodes: [
          { id: "gid://shopify/Product/2" },
          { id: "gid://shopify/Product/1" },
        ],
      },
    });

    expect(payload.productIds).toEqual([
      "gid://shopify/Product/2",
      "gid://shopify/Product/1",
    ]);
    expect(payload.sources[0].inclusion?.conditions[0].inputKey).toBe(
      "productTag",
    );
    expect(payload.ruleSet?.rules[0].condition).toBe("sale");
  });

  it("normalizes a 3-level menu and ignores a fourth level", () => {
    const menu = normalizeMenu({
      id: "gid://shopify/Menu/1",
      handle: "main-menu",
      title: "Main menu",
      items: [
        {
          id: "1",
          title: "Shop",
          type: "COLLECTIONS",
          items: [
            {
              id: "2",
              title: "Women",
              type: "COLLECTION",
              items: [
                {
                  id: "3",
                  title: "Dresses",
                  type: "COLLECTION",
                  items: [{ id: "4", title: "Too deep", type: "HTTP" }],
                },
              ],
            },
          ],
        },
      ],
    });

    expect(countMenuItems(menu.items)).toBe(3);
    expect(menu.items[0].items[0].items[0].items).toEqual([]);
  });

  it("hashes equivalent payloads the same after dropping source ids", () => {
    const a = toNormalizedResource(
      "COLLECTION",
      normalizeCollection({
        id: "gid://shopify/Collection/1",
        handle: "a",
        title: "A",
        sources: [
          {
            __typename: "CollectionConditionsSource",
            id: "source-1",
            title: "Manual",
            inclusion: { selections: { nodes: [] }, conditions: [] },
          },
        ],
      }),
    );
    const b = toNormalizedResource(
      "COLLECTION",
      normalizeCollection({
        id: "gid://shopify/Collection/1",
        handle: "a",
        title: "A",
        sources: [
          {
            __typename: "CollectionConditionsSource",
            id: "source-2",
            title: "Manual",
            inclusion: { selections: { nodes: [] }, conditions: [] },
          },
        ],
      }),
    );
    expect(a.contentHash).toBe(b.contentHash);
  });

  it("normalizes redirects", () => {
    const redirect = normalizeRedirect({
      id: "gid://shopify/UrlRedirect/1",
      path: "/old",
      target: "/new",
    });
    expect(redirect.path).toBe("/old");
    expect(toNormalizedResource("REDIRECT", redirect).title).toBe("/old");
  });
});

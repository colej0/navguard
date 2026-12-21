import { describe, expect, it } from "vitest";
import { normalizeCollection, normalizeMenu } from "../app/lib/normalize";
import {
  buildCollectionCreate,
  buildCollectionReorder,
  buildCollectionUpdate,
  buildMenuCreate,
  buildMenuUpdate,
  buildUrlRedirectCreate,
  chunkMoves,
} from "../app/lib/restore-builders";

describe("restore mutation builders", () => {
  const collection = normalizeCollection({
    id: "gid://shopify/Collection/1",
    handle: "best-sellers",
    title: "Best Sellers",
    descriptionHtml: "<p>Hi</p>",
    sortOrder: "MANUAL",
    seo: { title: "SEO", description: "Desc" },
    image: { url: "https://cdn.example/a.png", altText: "A" },
    sources: [
      {
        __typename: "CollectionConditionsSource",
        title: "Tagged sale",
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
    productIds: ["gid://shopify/Product/2", "gid://shopify/Product/1"],
  });

  it("builds collectionCreate with sources and inclusion selections", () => {
    const variables = buildCollectionCreate(collection);
    expect(variables.collection.title).toBe("Best Sellers");
    expect(variables.collection.image).toEqual({
      src: "https://cdn.example/a.png",
      altText: "A",
    });
    const sources = variables.collection.sources as Array<{
      source: { inclusion: { conditions: unknown[]; selections: unknown[] } };
    }>;
    expect(sources[0].source.inclusion.conditions[0]).toEqual({
      productTag: {
        relation: "TAGGED_WITH",
        matchType: "ANY",
        values: ["sale"],
      },
    });
    expect(sources[0].source.inclusion.selections[0]).toMatchObject({
      productId: "gid://shopify/Product/2",
    });
  });

  it("rebuilds collection sources on update", () => {
    const variables = buildCollectionUpdate(collection, [
      "gid://shopify/CollectionConditionsSource/9",
    ]);
    expect(variables.collection.id).toBe(collection.id);
    expect(variables.collection.sourcesToDelete).toEqual([
      "gid://shopify/CollectionConditionsSource/9",
    ]);
    expect(Array.isArray(variables.collection.sourcesToCreate)).toBe(true);
  });

  it("builds sequential reorder moves for products that still exist", () => {
    const reorder = buildCollectionReorder(
      collection.id,
      collection.productIds,
      ["gid://shopify/Product/1", "gid://shopify/Product/2"],
    );
    expect(reorder.moves).toEqual([
      { id: "gid://shopify/Product/2", newPosition: "0" },
      { id: "gid://shopify/Product/1", newPosition: "1" },
    ]);
    expect(chunkMoves(reorder.moves, 1)).toHaveLength(2);
  });

  it("builds nested menu create and update payloads", () => {
    const menu = normalizeMenu({
      id: "gid://shopify/Menu/1",
      handle: "main-menu",
      title: "Main menu",
      items: [
        {
          id: "gid://shopify/MenuItem/1",
          title: "Shop",
          type: "COLLECTIONS",
          url: "/collections",
          items: [
            {
              id: "gid://shopify/MenuItem/2",
              title: "Sale",
              type: "COLLECTION",
              resourceId: "gid://shopify/Collection/1",
              items: [],
            },
          ],
        },
      ],
    });

    const created = buildMenuCreate(menu);
    expect(created.items[0]).not.toHaveProperty("id");
    expect((created.items[0].items as Array<{ title: string }>)[0].title).toBe(
      "Sale",
    );

    const updated = buildMenuUpdate(menu, { liveHandleLocked: true });
    expect(updated.handle).toBeUndefined();
    expect(updated.items[0].id).toBe("gid://shopify/MenuItem/1");
  });

  it("builds urlRedirectCreate variables", () => {
    expect(
      buildUrlRedirectCreate({
        id: "gid://shopify/UrlRedirect/1",
        path: "/old",
        target: "/new",
      }),
    ).toEqual({ urlRedirect: { path: "/old", target: "/new" } });
  });
});

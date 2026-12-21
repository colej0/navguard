import { normalizeCondition } from "./conditions";
import { contentHash } from "./hash";
import type {
  CollectionPayload,
  CollectionRuleSet,
  MenuItemPayload,
  MenuPayload,
  NormalizedResource,
  NormalizedSelection,
  NormalizedSource,
  RedirectPayload,
} from "./types";

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}

function asString(value: unknown, fallback = ""): string {
  return value == null ? fallback : String(value);
}

function asNullableString(value: unknown): string | null {
  return value == null || value === "" ? null : String(value);
}

function normalizeSelections(raw: unknown): NormalizedSelection[] {
  const connection = asRecord(raw);
  const nodes = Array.isArray(connection.nodes)
    ? connection.nodes
    : Array.isArray(raw)
      ? raw
      : [];

  const selections: NormalizedSelection[] = [];
  for (const node of nodes) {
    const row = asRecord(node);
    const product = asRecord(row.product);
    const productId = asString(row.productId || product.id);
    if (!productId) continue;
    const variantIds = Array.isArray(row.variantIds)
      ? row.variantIds.map(String)
      : undefined;
    selections.push({ productId, variantIds });
  }
  return selections;
}

function normalizeRuleSet(raw: unknown): CollectionRuleSet | null {
  if (!raw || typeof raw !== "object") return null;
  const ruleSet = raw as {
    appliedDisjunctively?: boolean;
    rules?: Array<{ column?: string; relation?: string; condition?: string }>;
  };
  return {
    appliedDisjunctively: Boolean(ruleSet.appliedDisjunctively),
    rules: (ruleSet.rules || []).map((rule) => ({
      column: asString(rule.column),
      relation: asString(rule.relation),
      condition: asString(rule.condition),
    })),
  };
}

export function normalizeSource(raw: unknown): NormalizedSource {
  const source = asRecord(raw);
  const typename = asString(source.__typename, "CollectionConditionsSource");
  const inclusion = asRecord(source.inclusion);
  const exclusion = source.exclusion ? asRecord(source.exclusion) : null;
  const collections = Array.isArray(source.collections)
    ? source.collections
        .map((collection) => asString(asRecord(collection).id))
        .filter(Boolean)
    : Array.isArray(source.collectionIds)
      ? source.collectionIds.map(String)
      : [];

  const normalized: NormalizedSource = {
    typename,
    id: asNullableString(source.id) ?? undefined,
    title: asString(source.title, "Source"),
    description: asNullableString(source.description),
    shareable: Boolean(source.shareable),
    targetType: asNullableString(source.targetType),
  };

  if (typename === "CollectionSubCollectionsSource") {
    normalized.collectionIds = collections;
    return normalized;
  }

  normalized.inclusion = {
    matchType: asNullableString(inclusion.matchType),
    conditions: Array.isArray(inclusion.conditions)
      ? inclusion.conditions.map((condition) =>
          normalizeCondition(asRecord(condition), "inclusion"),
        )
      : [],
    selections: normalizeSelections(inclusion.selections),
  };

  if (exclusion) {
    normalized.exclusion = {
      matchType: asNullableString(exclusion.matchType),
      conditions: Array.isArray(exclusion.conditions)
        ? exclusion.conditions.map((condition) =>
            normalizeCondition(asRecord(condition), "exclusion"),
          )
        : [],
      selections: normalizeSelections(exclusion.selections),
    };
  } else {
    normalized.exclusion = null;
  }

  return normalized;
}

export function normalizeCollection(raw: unknown): CollectionPayload {
  const collection = asRecord(raw);
  const seo = asRecord(collection.seo);
  const image = collection.image ? asRecord(collection.image) : null;
  const products = asRecord(collection.products);
  const productNodes = Array.isArray(products.nodes)
    ? products.nodes
    : Array.isArray(collection.productIds)
      ? collection.productIds.map((id) => ({ id }))
      : [];

  const sources = Array.isArray(collection.sources)
    ? collection.sources.map(normalizeSource)
    : [];

  return {
    id: asString(collection.id),
    handle: asString(collection.handle),
    title: asString(collection.title),
    descriptionHtml: asString(collection.descriptionHtml),
    sortOrder: asString(collection.sortOrder, "MANUAL"),
    templateSuffix: asNullableString(collection.templateSuffix),
    seo: {
      title: asNullableString(seo.title),
      description: asNullableString(seo.description),
    },
    image: image
      ? {
          url: asNullableString(image.url || image.src),
          altText: asNullableString(image.altText),
        }
      : null,
    ruleSet: normalizeRuleSet(collection.ruleSet),
    sources,
    productIds: productNodes
      .map((node) => asString(asRecord(node).id || node))
      .filter(Boolean),
  };
}

export function normalizeMenuItem(raw: unknown, depth = 1): MenuItemPayload {
  const item = asRecord(raw);
  const children =
    depth < 3 && Array.isArray(item.items)
      ? item.items.map((child) => normalizeMenuItem(child, depth + 1))
      : [];

  return {
    id: asNullableString(item.id) ?? undefined,
    title: asString(item.title),
    type: asString(item.type, "HTTP"),
    url: asNullableString(item.url),
    resourceId: asNullableString(item.resourceId),
    tags: Array.isArray(item.tags) ? item.tags.map(String) : [],
    items: children,
  };
}

export function normalizeMenu(raw: unknown): MenuPayload {
  const menu = asRecord(raw);
  return {
    id: asString(menu.id),
    handle: asString(menu.handle),
    title: asString(menu.title),
    items: Array.isArray(menu.items)
      ? menu.items.map((item) => normalizeMenuItem(item, 1))
      : [],
  };
}

export function normalizeRedirect(raw: unknown): RedirectPayload {
  const redirect = asRecord(raw);
  return {
    id: asString(redirect.id),
    path: asString(redirect.path),
    target: asString(redirect.target),
  };
}

function stripVolatile<T>(payload: T): T {
  return JSON.parse(
    JSON.stringify(payload, (key, value) => {
      if (key === "id" && typeof value === "string" && value.includes("/MenuItem/")) {
        return undefined;
      }
      return value;
    }),
  ) as T;
}

export function toNormalizedResource(
  resourceType: NormalizedResource["resourceType"],
  payload: CollectionPayload | MenuPayload | RedirectPayload,
): NormalizedResource {
  const hashSource =
    resourceType === "MENU"
      ? stripVolatile(payload)
      : resourceType === "COLLECTION"
        ? {
            ...(payload as CollectionPayload),
            sources: (payload as CollectionPayload).sources.map((source) => ({
              ...source,
              id: undefined,
            })),
          }
        : payload;

  const handle =
    resourceType === "REDIRECT"
      ? (payload as RedirectPayload).path
      : (payload as CollectionPayload | MenuPayload).handle;

  const title =
    resourceType === "REDIRECT"
      ? (payload as RedirectPayload).path
      : (payload as CollectionPayload | MenuPayload).title;

  return {
    resourceType,
    shopifyId: payload.id,
    handle: handle || null,
    title,
    payload,
    contentHash: contentHash(hashSource),
  };
}

export function countMenuItems(items: MenuItemPayload[]): number {
  return items.reduce(
    (total, item) => total + 1 + countMenuItems(item.items || []),
    0,
  );
}

export function flattenMenuItems(
  items: MenuItemPayload[],
  prefix = "",
): Array<{ path: string; item: MenuItemPayload }> {
  const rows: Array<{ path: string; item: MenuItemPayload }> = [];
  items.forEach((item, index) => {
    const path = prefix ? `${prefix}.${index}` : String(index);
    rows.push({ path, item });
    rows.push(...flattenMenuItems(item.items || [], path));
  });
  return rows;
}

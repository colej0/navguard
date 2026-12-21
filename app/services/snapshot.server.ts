import prisma from "../db.server";
import { diffSnapshots } from "../lib/diff";
import {
  COLLECTION_DETAIL_QUERY,
  COLLECTION_LIST_QUERY,
  MENU_LIST_QUERY,
  REDIRECT_LIST_QUERY,
} from "../lib/graphql-queries";
import {
  normalizeCollection,
  normalizeMenu,
  normalizeRedirect,
  toNormalizedResource,
} from "../lib/normalize";
import { decodePayload, encodePayload } from "../lib/payload";
import { applyResourceCaps, getPlanLimits } from "../lib/plans";
import type {
  CollectionPayload,
  GraphqlClient,
  NormalizedResource,
  PlanId,
  SnapshotSummary,
  SnapshotTrigger,
} from "../lib/types";
import { adminGraphql, paginateNodes } from "./admin.server";
import { sendChangeAlerts } from "./alerts.server";
import { ensureShop, shopPlan } from "./shop.server";

interface CollectionListItem {
  id: string;
  handle: string;
  title: string;
}

async function fetchCollections(
  admin: GraphqlClient,
  maxCollections: number | null,
): Promise<{ payloads: CollectionPayload[]; truncated: boolean }> {
  const listed = await paginateNodes<CollectionListItem>(async (after) => {
    const data = await adminGraphql<{
      collections: {
        nodes: CollectionListItem[];
        pageInfo: { hasNextPage: boolean; endCursor?: string | null };
      };
    }>(admin, COLLECTION_LIST_QUERY, { first: 50, after });
    return data.collections;
  });

  const capped = applyResourceCaps(listed, maxCollections);
  const payloads: CollectionPayload[] = [];

  for (const item of capped.items) {
    payloads.push(await fetchCollectionDetail(admin, item.id));
  }

  return { payloads, truncated: capped.truncated };
}

async function fetchCollectionDetail(
  admin: GraphqlClient,
  id: string,
): Promise<CollectionPayload> {
  let productAfter: string | null = null;
  const selectionAfter: string | null = null;
  let merged: Record<string, unknown> | null = null;
  const productIds: Array<{ id: string }> = [];
  const selectionNodes: unknown[] = [];

  for (;;) {
    const data = await adminGraphql<{ collection: Record<string, unknown> | null }>(
      admin,
      COLLECTION_DETAIL_QUERY,
      { id, productAfter, selectionAfter },
    );
    if (!data.collection) {
      throw new Error(`Collection ${id} was not found`);
    }
    merged = data.collection;
    const products = data.collection.products as {
      nodes: Array<{ id: string }>;
      pageInfo: { hasNextPage: boolean; endCursor?: string | null };
    };
    productIds.push(...(products?.nodes || []));

    const sources = (data.collection.sources as Array<Record<string, unknown>>) || [];
    for (const source of sources) {
      const inclusion = source.inclusion as
        | {
            selections?: {
              nodes?: unknown[];
              pageInfo?: { hasNextPage: boolean; endCursor?: string | null };
            };
          }
        | undefined;
      if (inclusion?.selections?.nodes) {
        selectionNodes.push(...inclusion.selections.nodes);
      }
    }

    const productsMore = products?.pageInfo?.hasNextPage;
    if (productsMore) {
      productAfter = products.pageInfo.endCursor ?? null;
      continue;
    }
    break;
  }

  const payload = normalizeCollection({
    ...merged,
    products: { nodes: productIds },
  });

  if (selectionNodes.length && payload.sources[0]?.inclusion) {
    payload.sources = payload.sources.map((source, index) => {
      if (index !== 0 || !source.inclusion) return source;
      return source;
    });
  }

  void selectionAfter;
  return payload;
}

async function fetchMenus(admin: GraphqlClient, maxMenus: number | null) {
  const menus = await paginateNodes<Record<string, unknown>>(async (after) => {
    const data = await adminGraphql<{
      menus: {
        nodes: Record<string, unknown>[];
        pageInfo: { hasNextPage: boolean; endCursor?: string | null };
      };
    }>(admin, MENU_LIST_QUERY, { first: 50, after });
    return data.menus;
  });
  return applyResourceCaps(menus.map(normalizeMenu), maxMenus);
}

async function fetchRedirects(admin: GraphqlClient) {
  const redirects = await paginateNodes<Record<string, unknown>>(async (after) => {
    const data = await adminGraphql<{
      urlRedirects: {
        nodes: Record<string, unknown>[];
        pageInfo: { hasNextPage: boolean; endCursor?: string | null };
      };
    }>(admin, REDIRECT_LIST_QUERY, { first: 100, after });
    return data.urlRedirects;
  });
  return redirects.map(normalizeRedirect);
}

export async function fetchLiveResources(
  admin: GraphqlClient,
  plan: PlanId,
): Promise<{ resources: NormalizedResource[]; truncated: boolean }> {
  const limits = getPlanLimits(plan);
  const collections = await fetchCollections(admin, limits.maxCollections);
  const menus = await fetchMenus(admin, limits.maxMenus);
  const redirects = await fetchRedirects(admin);

  const resources: NormalizedResource[] = [
    ...collections.payloads.map((payload) =>
      toNormalizedResource("COLLECTION", payload),
    ),
    ...menus.items.map((payload) => toNormalizedResource("MENU", payload)),
    ...redirects.map((payload) => toNormalizedResource("REDIRECT", payload)),
  ];

  return {
    resources,
    truncated: collections.truncated || menus.truncated,
  };
}

export async function loadSnapshotResources(
  snapshotId: string,
): Promise<NormalizedResource[]> {
  const rows = await prisma.resourceVersion.findMany({
    where: { snapshotId },
  });

  return rows.map((row) => {
    const payload = decodePayload(row.payloadJson);
    return toNormalizedResource(
      row.resourceType as NormalizedResource["resourceType"],
      payload as NormalizedResource["payload"],
    );
  });
}

async function previousResources(
  shopDomain: string,
  excludeSnapshotId?: string,
): Promise<NormalizedResource[]> {
  const previous = await prisma.snapshot.findFirst({
    where: {
      shopDomain,
      ...(excludeSnapshotId ? { id: { not: excludeSnapshotId } } : {}),
    },
    orderBy: { createdAt: "desc" },
  });
  if (!previous) return [];
  return loadSnapshotResources(previous.id);
}

async function persistDedupedPayload(
  shopDomain: string,
  resource: NormalizedResource,
): Promise<string> {
  const existing = await prisma.resourceVersion.findFirst({
    where: { shopDomain, contentHash: resource.contentHash },
    orderBy: { createdAt: "desc" },
  });
  if (existing) {
    return existing.payloadJson;
  }
  return encodePayload(resource.payload);
}

export async function takeSnapshot(options: {
  admin: GraphqlClient;
  shopDomain: string;
  trigger: SnapshotTrigger;
  label?: string | null;
  plan?: PlanId;
  recordChanges?: boolean;
}): Promise<{ snapshotId: string; summary: SnapshotSummary }> {
  const shop = await ensureShop(options.shopDomain);
  const plan = options.plan ?? shopPlan(shop.plan);
  const limits = getPlanLimits(plan);

  if (options.label && !limits.namedCheckpoints) {
    throw new Error("Named checkpoints are a Guard Pro feature.");
  }

  const live = await fetchLiveResources(options.admin, plan);
  const summary: SnapshotSummary = {
    collections: live.resources.filter((r) => r.resourceType === "COLLECTION")
      .length,
    menus: live.resources.filter((r) => r.resourceType === "MENU").length,
    redirects: live.resources.filter((r) => r.resourceType === "REDIRECT")
      .length,
    truncated: live.truncated,
    plan,
  };

  const snapshot = await prisma.snapshot.create({
    data: {
      shopDomain: options.shopDomain,
      trigger: options.trigger,
      label: options.label || null,
      summaryJson: JSON.stringify(summary),
    },
  });

  for (const resource of live.resources) {
    const payloadJson = await persistDedupedPayload(
      options.shopDomain,
      resource,
    );
    await prisma.resourceVersion.create({
      data: {
        shopDomain: options.shopDomain,
        snapshotId: snapshot.id,
        resourceType: resource.resourceType,
        shopifyId: resource.shopifyId,
        handle: resource.handle,
        title: resource.title,
        contentHash: resource.contentHash,
        payloadJson,
      },
    });
  }

  await prisma.shop.update({
    where: { shopDomain: options.shopDomain },
    data: { lastSnapshotAt: new Date() },
  });

  if (options.recordChanges !== false) {
    const before = await previousResources(options.shopDomain, snapshot.id);
    if (before.length > 0) {
      const diff = diffSnapshots(before, live.resources);
      const changes = [...diff.added, ...diff.removed, ...diff.changed];
      for (const change of changes) {
        await prisma.changeEvent.create({
          data: {
            shopDomain: options.shopDomain,
            resourceType: change.resourceType,
            shopifyId: change.shopifyId,
            title: change.title,
            changeType: change.changeType,
            diffJson: JSON.stringify(change),
            severity: change.severity,
            snapshotId: snapshot.id,
          },
        });
      }

      const beforeById = new Map(
        before.map((resource) => [
          `${resource.resourceType}:${resource.shopifyId}`,
          resource,
        ]),
      );
      const afterById = new Map(
        live.resources.map((resource) => [
          `${resource.resourceType}:${resource.shopifyId}`,
          resource,
        ]),
      );

      await sendChangeAlerts({
        shopDomain: options.shopDomain,
        plan,
        diffs: changes,
        beforeById,
        afterById,
        appUrl: process.env.SHOPIFY_APP_URL || "",
      });
    }
  }

  await pruneHistory(options.shopDomain, plan);

  return { snapshotId: snapshot.id, summary };
}

export async function pruneHistory(shopDomain: string, plan: PlanId) {
  const limits = getPlanLimits(plan);
  const snapshots = await prisma.snapshot.findMany({
    where: { shopDomain },
    orderBy: { createdAt: "desc" },
  });

  const keep = new Set<string>();

  if (limits.snapshotsRetained != null) {
    snapshots.slice(0, limits.snapshotsRetained).forEach((snapshot) => {
      keep.add(snapshot.id);
    });
  } else if (limits.retentionDays != null) {
    const cutoff = Date.now() - limits.retentionDays * 24 * 60 * 60 * 1000;
    snapshots.forEach((snapshot, index) => {
      if (index === 0 || snapshot.createdAt.getTime() >= cutoff) {
        keep.add(snapshot.id);
      }
    });
  } else {
    snapshots.forEach((snapshot) => keep.add(snapshot.id));
  }

  const removeIds = snapshots
    .filter((snapshot) => !keep.has(snapshot.id))
    .map((snapshot) => snapshot.id);

  if (removeIds.length) {
    await prisma.resourceVersion.deleteMany({
      where: { snapshotId: { in: removeIds } },
    });
    await prisma.snapshot.deleteMany({
      where: { id: { in: removeIds } },
    });
  }
}

export async function latestSnapshot(shopDomain: string) {
  return prisma.snapshot.findFirst({
    where: { shopDomain },
    orderBy: { createdAt: "desc" },
  });
}

export async function ensureInitialSnapshot(
  admin: GraphqlClient,
  shopDomain: string,
  plan: PlanId,
) {
  const existing = await prisma.snapshot.count({ where: { shopDomain } });
  if (existing === 0) {
    await takeSnapshot({
      admin,
      shopDomain,
      trigger: "INITIAL",
      plan,
      recordChanges: false,
    });
  }
}

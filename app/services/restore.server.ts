import prisma from "../db.server";
import {
  COLLECTION_EXISTS_QUERY,
  MENU_DETAIL_QUERY,
  REDIRECT_BY_PATH_QUERY,
} from "../lib/graphql-queries";
import { decodePayload } from "../lib/payload";
import { assertRestoreAllowed } from "../lib/plans";
import {
  COLLECTION_CREATE_MUTATION,
  COLLECTION_REORDER_MUTATION,
  COLLECTION_UPDATE_MUTATION,
  JOB_QUERY,
  MENU_CREATE_MUTATION,
  MENU_UPDATE_MUTATION,
  URL_REDIRECT_CREATE_MUTATION,
  URL_REDIRECT_UPDATE_MUTATION,
  buildCollectionCreate,
  buildCollectionReorder,
  buildCollectionUpdate,
  buildMenuCreate,
  buildMenuUpdate,
  buildUrlRedirectCreate,
  buildUrlRedirectUpdate,
  chunkMoves,
} from "../lib/restore-builders";
import type {
  CollectionPayload,
  GraphqlClient,
  MenuPayload,
  PlanId,
  RedirectPayload,
  ResourceType,
} from "../lib/types";
import {
  adminGraphql,
  pollJob,
  userErrorsMessage,
} from "./admin.server";
import { takeSnapshot } from "./snapshot.server";

async function loadResourceFromSnapshot(
  snapshotId: string,
  resourceType: ResourceType,
  shopifyId: string,
) {
  const row = await prisma.resourceVersion.findFirst({
    where: { snapshotId, resourceType, shopifyId },
  });
  if (!row) {
    throw new Error("That resource is not in the selected snapshot.");
  }
  return decodePayload(row.payloadJson);
}

async function collectionExists(admin: GraphqlClient, id: string) {
  const data = await adminGraphql<{
    collection: {
      id: string;
      sources: Array<{ id: string }>;
      products: {
        nodes: Array<{ id: string }>;
        pageInfo: { hasNextPage: boolean; endCursor?: string | null };
      };
    } | null;
  }>(admin, COLLECTION_EXISTS_QUERY, { id });
  return data.collection;
}

async function currentProductIds(
  admin: GraphqlClient,
  collectionId: string,
): Promise<string[]> {
  const ids: string[] = [];
  let after: string | null = null;
  for (;;) {
    const data: {
      collection: {
        products: {
          nodes: Array<{ id: string }>;
          pageInfo: { hasNextPage: boolean; endCursor?: string | null };
        };
      } | null;
    } = await adminGraphql(
      admin,
      `#graphql
        query NavGuardCollectionProducts($id: ID!, $after: String) {
          collection(id: $id) {
            products(first: 250, after: $after) {
              nodes { id }
              pageInfo { hasNextPage endCursor }
            }
          }
        }
      `,
      { id: collectionId, after },
    );
    if (!data.collection) break;
    ids.push(...data.collection.products.nodes.map((node) => node.id));
    if (!data.collection.products.pageInfo.hasNextPage) break;
    after = data.collection.products.pageInfo.endCursor ?? null;
  }
  return ids;
}

async function restoreCollection(
  admin: GraphqlClient,
  payload: CollectionPayload,
) {
  const existing = await collectionExists(admin, payload.id);
  let collectionId = payload.id;
  const jobs: string[] = [];

  if (!existing) {
    const created = await adminGraphql<{
      collectionCreate: {
        collection: { id: string } | null;
        userErrors: Array<{ message: string }>;
      };
    }>(admin, COLLECTION_CREATE_MUTATION, buildCollectionCreate(payload));
    const error = userErrorsMessage(created.collectionCreate.userErrors);
    if (error || !created.collectionCreate.collection) {
      throw new Error(error || "collectionCreate failed");
    }
    collectionId = created.collectionCreate.collection.id;
  } else {
    const updated = await adminGraphql<{
      collectionUpdate: {
        collection: { id: string } | null;
        job: { id: string; done: boolean } | null;
        userErrors: Array<{ message: string }>;
      };
    }>(
      admin,
      COLLECTION_UPDATE_MUTATION,
      buildCollectionUpdate(
        payload,
        existing.sources.map((source) => source.id),
      ),
    );
    const error = userErrorsMessage(updated.collectionUpdate.userErrors);
    if (error) throw new Error(error);
    if (updated.collectionUpdate.job?.id && !updated.collectionUpdate.job.done) {
      jobs.push(updated.collectionUpdate.job.id);
    }
  }

  for (const jobId of jobs) {
    await pollJob(admin, jobId, JOB_QUERY);
  }

  if (payload.sortOrder === "MANUAL" && payload.productIds.length > 0) {
    const liveIds = await currentProductIds(admin, collectionId);
    const reorder = buildCollectionReorder(
      collectionId,
      payload.productIds,
      liveIds,
    );
    for (const moves of chunkMoves(reorder.moves)) {
      if (moves.length === 0) continue;
      const result = await adminGraphql<{
        collectionReorderProducts: {
          job: { id: string; done: boolean } | null;
          userErrors: Array<{ message: string }>;
        };
      }>(admin, COLLECTION_REORDER_MUTATION, {
        id: collectionId,
        moves,
      });
      const error = userErrorsMessage(
        result.collectionReorderProducts.userErrors,
      );
      if (error) throw new Error(error);
      if (
        result.collectionReorderProducts.job?.id &&
        !result.collectionReorderProducts.job.done
      ) {
        await pollJob(
          admin,
          result.collectionReorderProducts.job.id,
          JOB_QUERY,
        );
      }
    }
  }

  return { collectionId };
}

async function restoreMenu(admin: GraphqlClient, payload: MenuPayload) {
  const live = await adminGraphql<{
    menu: { id: string; handle: string } | null;
  }>(admin, MENU_DETAIL_QUERY, { id: payload.id });

  if (!live.menu) {
    const created = await adminGraphql<{
      menuCreate: {
        menu: { id: string } | null;
        userErrors: Array<{ message: string }>;
      };
    }>(admin, MENU_CREATE_MUTATION, buildMenuCreate(payload));
    const error = userErrorsMessage(created.menuCreate.userErrors);
    if (error || !created.menuCreate.menu) {
      throw new Error(error || "menuCreate failed");
    }
    return { menuId: created.menuCreate.menu.id };
  }

  const lockedHandles = new Set(["main-menu", "footer"]);
  const updated = await adminGraphql<{
    menuUpdate: {
      menu: { id: string } | null;
      userErrors: Array<{ message: string }>;
    };
  }>(
    admin,
    MENU_UPDATE_MUTATION,
    buildMenuUpdate(payload, {
      preserveIds: true,
      liveHandleLocked: lockedHandles.has(live.menu.handle),
    }),
  );
  const error = userErrorsMessage(updated.menuUpdate.userErrors);
  if (error) throw new Error(error);
  return { menuId: payload.id };
}

async function restoreRedirect(admin: GraphqlClient, payload: RedirectPayload) {
  const found = await adminGraphql<{
    urlRedirects: { nodes: Array<{ id: string; path: string; target: string }> };
  }>(admin, REDIRECT_BY_PATH_QUERY, { query: `path:${payload.path}` });

  const existing =
    found.urlRedirects.nodes.find((node) => node.path === payload.path) ||
    found.urlRedirects.nodes.find((node) => node.id === payload.id);

  if (!existing) {
    const created = await adminGraphql<{
      urlRedirectCreate: {
        urlRedirect: { id: string } | null;
        userErrors: Array<{ message: string }>;
      };
    }>(admin, URL_REDIRECT_CREATE_MUTATION, buildUrlRedirectCreate(payload));
    const error = userErrorsMessage(created.urlRedirectCreate.userErrors);
    if (error || !created.urlRedirectCreate.urlRedirect) {
      throw new Error(error || "urlRedirectCreate failed");
    }
    return { redirectId: created.urlRedirectCreate.urlRedirect.id };
  }

  const updated = await adminGraphql<{
    urlRedirectUpdate: {
      urlRedirect: { id: string } | null;
      userErrors: Array<{ message: string }>;
    };
  }>(
    admin,
    URL_REDIRECT_UPDATE_MUTATION,
    buildUrlRedirectUpdate({ ...payload, id: existing.id }),
  );
  const error = userErrorsMessage(updated.urlRedirectUpdate.userErrors);
  if (error) throw new Error(error);
  return { redirectId: existing.id };
}

export async function restoreResource(options: {
  admin: GraphqlClient;
  shopDomain: string;
  plan: PlanId;
  snapshotId: string;
  resourceType: ResourceType;
  shopifyId: string;
}) {
  assertRestoreAllowed(options.plan);

  const payload = await loadResourceFromSnapshot(
    options.snapshotId,
    options.resourceType,
    options.shopifyId,
  );

  const preRestore = await takeSnapshot({
    admin: options.admin,
    shopDomain: options.shopDomain,
    trigger: "PRE_RESTORE",
    plan: options.plan,
    recordChanges: false,
    label: options.plan === "GUARD_PRO" ? "Pre-Restore Checkpoint" : null,
  });

  let detail: Record<string, unknown> = {};
  let status = "SUCCESS";
  let title = options.shopifyId;

  try {
    if (options.resourceType === "COLLECTION") {
      const collection = payload as CollectionPayload;
      title = collection.title;
      detail = await restoreCollection(options.admin, collection);
    } else if (options.resourceType === "MENU") {
      const menu = payload as MenuPayload;
      title = menu.title;
      detail = await restoreMenu(options.admin, menu);
    } else {
      const redirect = payload as RedirectPayload;
      title = redirect.path;
      detail = await restoreRedirect(options.admin, redirect);
    }
  } catch (error) {
    status = "FAILED";
    detail = {
      error: error instanceof Error ? error.message : String(error),
    };
    await prisma.restoreLog.create({
      data: {
        shopDomain: options.shopDomain,
        resourceType: options.resourceType,
        shopifyId: options.shopifyId,
        title,
        snapshotId: options.snapshotId,
        preRestoreId: preRestore.snapshotId,
        status,
        detailJson: JSON.stringify(detail),
      },
    });
    throw error;
  }

  await prisma.restoreLog.create({
    data: {
      shopDomain: options.shopDomain,
      resourceType: options.resourceType,
      shopifyId: options.shopifyId,
      title,
      snapshotId: options.snapshotId,
      preRestoreId: preRestore.snapshotId,
      status,
      detailJson: JSON.stringify(detail),
    },
  });

  return { preRestoreId: preRestore.snapshotId, detail };
}

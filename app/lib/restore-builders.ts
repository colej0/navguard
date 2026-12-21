import { conditionToInput } from "./conditions";
import type {
  CollectionPayload,
  MenuItemPayload,
  MenuPayload,
  NormalizedSource,
  RedirectPayload,
} from "./types";

export interface CollectionCreateVariables {
  collection: Record<string, unknown>;
}

export interface CollectionUpdateVariables {
  collection: Record<string, unknown>;
}

export interface CollectionReorderVariables {
  id: string;
  moves: Array<{ id: string; newPosition: string }>;
}

export interface MenuCreateVariables {
  title: string;
  handle: string;
  items: Array<Record<string, unknown>>;
}

export interface MenuUpdateVariables {
  id: string;
  title: string;
  handle?: string;
  items: Array<Record<string, unknown>>;
}

export interface UrlRedirectCreateVariables {
  urlRedirect: { path: string; target: string };
}

export interface UrlRedirectUpdateVariables {
  id: string;
  urlRedirect: { path: string; target: string };
}

function sourceToCreateInput(source: NormalizedSource): Record<string, unknown> {
  if (source.typename === "CollectionSubCollectionsSource") {
    return {
      subCollections: {
        title: source.title,
        collectionIds: source.collectionIds || [],
      },
    };
  }

  const inclusionConditions = (source.inclusion?.conditions || [])
    .map(conditionToInput)
    .filter((entry): entry is Record<string, unknown> => Boolean(entry));

  const exclusionConditions = (source.exclusion?.conditions || [])
    .map(conditionToInput)
    .filter((entry): entry is Record<string, unknown> => Boolean(entry));

  const sourceInput: Record<string, unknown> = {
    title: source.title,
    description: source.description || undefined,
    targetType: source.targetType || "PRODUCTS",
    inclusion: {
      matchType: source.inclusion?.matchType || undefined,
      conditions: inclusionConditions,
      selections: (source.inclusion?.selections || []).map((selection) => ({
        productId: selection.productId,
        variantIds: selection.variantIds,
      })),
    },
  };

  if (
    source.exclusion &&
    ((source.exclusion.conditions && source.exclusion.conditions.length > 0) ||
      (source.exclusion.selections && source.exclusion.selections.length > 0))
  ) {
    sourceInput.exclusion = {
      matchType: source.exclusion.matchType || undefined,
      conditions: exclusionConditions,
      selections: (source.exclusion.selections || []).map((selection) => ({
        productId: selection.productId,
      })),
    };
  }

  return { source: sourceInput };
}

function collectionMetadata(payload: CollectionPayload): Record<string, unknown> {
  const input: Record<string, unknown> = {
    title: payload.title,
    handle: payload.handle,
    descriptionHtml: payload.descriptionHtml,
    sortOrder: payload.sortOrder,
    templateSuffix: payload.templateSuffix,
    seo: {
      title: payload.seo.title,
      description: payload.seo.description,
    },
  };

  if (payload.image?.url) {
    input.image = {
      src: payload.image.url,
      altText: payload.image.altText,
    };
  }

  return input;
}

export function buildCollectionCreate(
  payload: CollectionPayload,
): CollectionCreateVariables {
  return {
    collection: {
      ...collectionMetadata(payload),
      sources: payload.sources.map(sourceToCreateInput),
    },
  };
}

export function buildCollectionUpdate(
  payload: CollectionPayload,
  existingSourceIds: string[],
): CollectionUpdateVariables {
  return {
    collection: {
      id: payload.id,
      ...collectionMetadata(payload),
      sourcesToDelete: existingSourceIds,
      sourcesToCreate: payload.sources.map(sourceToCreateInput),
    },
  };
}

/**
 * Build sequential moves that place products into the snapshot order.
 * Shopify applies each move against the list as it exists at that moment,
 * so walking the desired order from the top reconstructs the sequence.
 */
export function buildCollectionReorder(
  collectionId: string,
  desiredProductIds: string[],
  currentProductIds: string[],
): CollectionReorderVariables {
  const current = new Set(currentProductIds);
  const ordered = desiredProductIds.filter((id) => current.has(id));
  const moves = ordered.map((id, index) => ({
    id,
    newPosition: String(index),
  }));

  return { id: collectionId, moves };
}

export function chunkMoves<T>(moves: T[], size = 250): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < moves.length; i += size) {
    chunks.push(moves.slice(i, i + size));
  }
  return chunks;
}

function menuItemCreateInput(item: MenuItemPayload): Record<string, unknown> {
  const input: Record<string, unknown> = {
    title: item.title,
    type: item.type,
    items: (item.items || []).map(menuItemCreateInput),
  };
  if (item.url) input.url = item.url;
  if (item.resourceId) input.resourceId = item.resourceId;
  if (item.tags?.length) input.tags = item.tags;
  return input;
}

function menuItemUpdateInput(
  item: MenuItemPayload,
  preserveIds: boolean,
): Record<string, unknown> {
  const input: Record<string, unknown> = {
    title: item.title,
    type: item.type,
    items: (item.items || []).map((child) =>
      menuItemUpdateInput(child, preserveIds),
    ),
  };
  if (preserveIds && item.id) input.id = item.id;
  if (item.url) input.url = item.url;
  if (item.resourceId) input.resourceId = item.resourceId;
  if (item.tags?.length) input.tags = item.tags;
  return input;
}

export function buildMenuCreate(payload: MenuPayload): MenuCreateVariables {
  return {
    title: payload.title,
    handle: payload.handle,
    items: payload.items.map(menuItemCreateInput),
  };
}

export function buildMenuUpdate(
  payload: MenuPayload,
  options?: { preserveIds?: boolean; liveHandleLocked?: boolean },
): MenuUpdateVariables {
  const preserveIds = options?.preserveIds ?? true;
  const variables: MenuUpdateVariables = {
    id: payload.id,
    title: payload.title,
    items: payload.items.map((item) => menuItemUpdateInput(item, preserveIds)),
  };
  if (!options?.liveHandleLocked) {
    variables.handle = payload.handle;
  }
  return variables;
}

export function buildUrlRedirectCreate(
  payload: RedirectPayload,
): UrlRedirectCreateVariables {
  return {
    urlRedirect: {
      path: payload.path,
      target: payload.target,
    },
  };
}

export function buildUrlRedirectUpdate(
  payload: RedirectPayload,
): UrlRedirectUpdateVariables {
  return {
    id: payload.id,
    urlRedirect: {
      path: payload.path,
      target: payload.target,
    },
  };
}

export const COLLECTION_CREATE_MUTATION = `#graphql
  mutation NavGuardCollectionCreate($collection: CollectionCreateInput!) {
    collectionCreate(collection: $collection) {
      collection { id handle title }
      userErrors { field message }
    }
  }
`;

export const COLLECTION_UPDATE_MUTATION = `#graphql
  mutation NavGuardCollectionUpdate($collection: CollectionUpdateInput!) {
    collectionUpdate(collection: $collection) {
      collection { id handle title sortOrder }
      job { id done }
      userErrors { field message }
    }
  }
`;

export const COLLECTION_REORDER_MUTATION = `#graphql
  mutation NavGuardCollectionReorder($id: ID!, $moves: [MoveInput!]!) {
    collectionReorderProducts(id: $id, moves: $moves) {
      job { id done }
      userErrors { field message code }
    }
  }
`;

export const JOB_QUERY = `#graphql
  query NavGuardJob($id: ID!) {
    job(id: $id) { id done }
  }
`;

export const MENU_CREATE_MUTATION = `#graphql
  mutation NavGuardMenuCreate($title: String!, $handle: String!, $items: [MenuItemCreateInput!]!) {
    menuCreate(title: $title, handle: $handle, items: $items) {
      menu { id handle title }
      userErrors { field message code }
    }
  }
`;

export const MENU_UPDATE_MUTATION = `#graphql
  mutation NavGuardMenuUpdate($id: ID!, $title: String!, $handle: String, $items: [MenuItemUpdateInput!]!) {
    menuUpdate(id: $id, title: $title, handle: $handle, items: $items) {
      menu { id handle title }
      userErrors { field message code }
    }
  }
`;

export const URL_REDIRECT_CREATE_MUTATION = `#graphql
  mutation NavGuardUrlRedirectCreate($urlRedirect: UrlRedirectInput!) {
    urlRedirectCreate(urlRedirect: $urlRedirect) {
      urlRedirect { id path target }
      userErrors { field message code }
    }
  }
`;

export const URL_REDIRECT_UPDATE_MUTATION = `#graphql
  mutation NavGuardUrlRedirectUpdate($id: ID!, $urlRedirect: UrlRedirectInput!) {
    urlRedirectUpdate(id: $id, urlRedirect: $urlRedirect) {
      urlRedirect { id path target }
      userErrors { field message code }
    }
  }
`;

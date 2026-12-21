import { flattenMenuItems, countMenuItems } from "./normalize";
import { stableStringify } from "./hash";
import type {
  CollectionPayload,
  FieldDiff,
  MenuPayload,
  NormalizedResource,
  RedirectPayload,
  ResourceDiff,
  ResourceType,
  Severity,
  SnapshotDiff,
} from "./types";

function field(
  path: string,
  before: unknown,
  after: unknown,
): FieldDiff | null {
  if (stableStringify(before) === stableStringify(after)) {
    return null;
  }
  if (before === undefined || before === null || before === "") {
    return { path, kind: "added", after };
  }
  if (after === undefined || after === null || after === "") {
    return { path, kind: "removed", before };
  }
  return { path, kind: "changed", before, after };
}

function diffScalarFields(
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  paths: string[],
): FieldDiff[] {
  return paths
    .map((path) => field(path, before[path], after[path]))
    .filter((entry): entry is FieldDiff => Boolean(entry));
}

function diffCollection(
  before: CollectionPayload,
  after: CollectionPayload,
): FieldDiff[] {
  const fields: FieldDiff[] = [];
  fields.push(
    ...diffScalarFields(
      before as unknown as Record<string, unknown>,
      after as unknown as Record<string, unknown>,
      ["title", "handle", "descriptionHtml", "sortOrder", "templateSuffix"],
    ),
  );

  const seoTitle = field("seo.title", before.seo.title, after.seo.title);
  const seoDescription = field(
    "seo.description",
    before.seo.description,
    after.seo.description,
  );
  if (seoTitle) fields.push(seoTitle);
  if (seoDescription) fields.push(seoDescription);

  const imageUrl = field("image.url", before.image?.url, after.image?.url);
  if (imageUrl) fields.push(imageUrl);

  const ruleSet = field("ruleSet", before.ruleSet, after.ruleSet);
  if (ruleSet) fields.push(ruleSet);

  const sources = field(
    "sources",
    before.sources.map(stripSourceIds),
    after.sources.map(stripSourceIds),
  );
  if (sources) fields.push(sources);

  const products = field("productIds", before.productIds, after.productIds);
  if (products) fields.push(products);

  return fields;
}

function stripSourceIds(source: CollectionPayload["sources"][number]) {
  return { ...source, id: undefined };
}

function diffMenu(before: MenuPayload, after: MenuPayload): FieldDiff[] {
  const fields: FieldDiff[] = [];
  const title = field("title", before.title, after.title);
  const handle = field("handle", before.handle, after.handle);
  if (title) fields.push(title);
  if (handle) fields.push(handle);

  const beforeItems = flattenMenuItems(before.items);
  const afterItems = flattenMenuItems(after.items);
  const beforeMap = new Map(
    beforeItems.map((row) => [
      `${row.item.title}|${row.item.url || ""}|${row.item.resourceId || ""}|${row.path}`,
      row,
    ]),
  );
  const afterMap = new Map(
    afterItems.map((row) => [
      `${row.item.title}|${row.item.url || ""}|${row.item.resourceId || ""}|${row.path}`,
      row,
    ]),
  );

  const beforeKeys = new Set(
    beforeItems.map(
      (row) =>
        `${row.item.title}|${row.item.url || ""}|${row.item.resourceId || ""}`,
    ),
  );
  const afterKeys = new Set(
    afterItems.map(
      (row) =>
        `${row.item.title}|${row.item.url || ""}|${row.item.resourceId || ""}`,
    ),
  );

  for (const key of beforeKeys) {
    if (!afterKeys.has(key)) {
      const [titleValue, url] = key.split("|");
      fields.push({
        path: `items.${titleValue}`,
        kind: "removed",
        before: { title: titleValue, url },
      });
    }
  }
  for (const key of afterKeys) {
    if (!beforeKeys.has(key)) {
      const [titleValue, url] = key.split("|");
      fields.push({
        path: `items.${titleValue}`,
        kind: "added",
        after: { title: titleValue, url },
      });
    }
  }

  if (
    fields.filter((entry) => entry.path.startsWith("items.")).length === 0 &&
    stableStringify(beforeItems.map((row) => row.path + row.item.title)) !==
      stableStringify(afterItems.map((row) => row.path + row.item.title))
  ) {
    fields.push({
      path: "items.order",
      kind: "changed",
      before: beforeItems.map((row) => row.item.title),
      after: afterItems.map((row) => row.item.title),
    });
  }

  void beforeMap;
  void afterMap;
  return fields;
}

function diffRedirect(
  before: RedirectPayload,
  after: RedirectPayload,
): FieldDiff[] {
  return [
    field("path", before.path, after.path),
    field("target", before.target, after.target),
  ].filter((entry): entry is FieldDiff => Boolean(entry));
}

function severityFor(
  resourceType: ResourceType,
  changeType: ResourceDiff["changeType"],
  fields: FieldDiff[],
  before?: NormalizedResource,
  after?: NormalizedResource,
): Severity {
  if (changeType === "DELETED") return "HIGH";
  if (changeType === "CREATED") return "MEDIUM";

  if (resourceType === "MENU" && before && after) {
    const lost =
      countMenuItems((before.payload as MenuPayload).items) -
      countMenuItems((after.payload as MenuPayload).items);
    if (lost >= 3) return "HIGH";
    if (lost > 0) return "MEDIUM";
  }

  if (resourceType === "COLLECTION" && before && after) {
    const prev = before.payload as CollectionPayload;
    const next = after.payload as CollectionPayload;
    const productDelta = Math.abs(prev.productIds.length - next.productIds.length);
    const baseline = Math.max(prev.productIds.length, 1);
    if (productDelta / baseline >= 0.2) return "HIGH";
    if (fields.some((entry) => entry.path === "ruleSet" || entry.path === "sources")) {
      return "HIGH";
    }
  }

  if (fields.some((entry) => entry.path === "handle" || entry.path === "path")) {
    return "MEDIUM";
  }

  return fields.length > 2 ? "MEDIUM" : "LOW";
}

function summarize(diff: Omit<ResourceDiff, "summary" | "severity">): string {
  if (diff.changeType === "DELETED") {
    return `${labelFor(diff.resourceType)} '${diff.title}' deleted`;
  }
  if (diff.changeType === "CREATED") {
    return `${labelFor(diff.resourceType)} '${diff.title}' created`;
  }

  if (diff.resourceType === "MENU") {
    const removed = diff.fields.filter((entry) => entry.kind === "removed").length;
    const added = diff.fields.filter((entry) => entry.kind === "added").length;
    if (removed > 0) {
      return `Menu '${diff.title}' lost ${removed} link${removed === 1 ? "" : "s"}`;
    }
    if (added > 0) {
      return `Menu '${diff.title}' gained ${added} link${added === 1 ? "" : "s"}`;
    }
  }

  const changed = diff.fields.map((entry) => entry.path).slice(0, 3).join(", ");
  return `${labelFor(diff.resourceType)} '${diff.title}' changed (${changed || "fields"})`;
}

function labelFor(resourceType: ResourceType): string {
  if (resourceType === "COLLECTION") return "Collection";
  if (resourceType === "MENU") return "Menu";
  return "URL redirect";
}

export function diffResource(
  before: NormalizedResource | undefined,
  after: NormalizedResource | undefined,
): ResourceDiff | null {
  if (!before && !after) return null;

  if (!before && after) {
    const base = {
      resourceType: after.resourceType,
      shopifyId: after.shopifyId,
      title: after.title,
      handle: after.handle,
      changeType: "CREATED" as const,
      fields: [
        {
          path: after.resourceType.toLowerCase(),
          kind: "added" as const,
          after: after.payload,
        },
      ],
    };
    return {
      ...base,
      severity: severityFor(after.resourceType, "CREATED", base.fields),
      summary: summarize(base),
    };
  }

  if (before && !after) {
    const base = {
      resourceType: before.resourceType,
      shopifyId: before.shopifyId,
      title: before.title,
      handle: before.handle,
      changeType: "DELETED" as const,
      fields: [
        {
          path: before.resourceType.toLowerCase(),
          kind: "removed" as const,
          before: before.payload,
        },
      ],
    };
    return {
      ...base,
      severity: "HIGH",
      summary: summarize(base),
    };
  }

  if (!before || !after) return null;
  if (before.contentHash === after.contentHash) return null;

  let fields: FieldDiff[] = [];
  if (before.resourceType === "COLLECTION") {
    fields = diffCollection(
      before.payload as CollectionPayload,
      after.payload as CollectionPayload,
    );
  } else if (before.resourceType === "MENU") {
    fields = diffMenu(
      before.payload as MenuPayload,
      after.payload as MenuPayload,
    );
  } else {
    fields = diffRedirect(
      before.payload as RedirectPayload,
      after.payload as RedirectPayload,
    );
  }

  if (fields.length === 0) {
    fields = [
      {
        path: "payload",
        kind: "changed",
        before: before.payload,
        after: after.payload,
      },
    ];
  }

  const base = {
    resourceType: before.resourceType,
    shopifyId: after.shopifyId,
    title: after.title || before.title,
    handle: after.handle ?? before.handle,
    changeType: "UPDATED" as const,
    fields,
  };

  return {
    ...base,
    severity: severityFor(before.resourceType, "UPDATED", fields, before, after),
    summary: summarize(base),
  };
}

export function diffSnapshots(
  before: NormalizedResource[],
  after: NormalizedResource[],
): SnapshotDiff {
  const beforeMap = new Map(
    before.map((resource) => [
      `${resource.resourceType}:${resource.shopifyId}`,
      resource,
    ]),
  );
  const afterMap = new Map(
    after.map((resource) => [
      `${resource.resourceType}:${resource.shopifyId}`,
      resource,
    ]),
  );

  const added: ResourceDiff[] = [];
  const removed: ResourceDiff[] = [];
  const changed: ResourceDiff[] = [];
  let unchangedCount = 0;

  for (const [key, resource] of afterMap) {
    const previous = beforeMap.get(key);
    const diff = diffResource(previous, resource);
    if (!diff) {
      unchangedCount += 1;
      continue;
    }
    if (diff.changeType === "CREATED") added.push(diff);
    else changed.push(diff);
  }

  for (const [key, resource] of beforeMap) {
    if (!afterMap.has(key)) {
      const diff = diffResource(resource, undefined);
      if (diff) removed.push(diff);
    }
  }

  return { added, removed, changed, unchangedCount };
}

export function shouldSendAlert(options: {
  diff: ResourceDiff;
  notifyOnDelete: boolean;
  menuItemThreshold: number;
  collectionChangePercent: number;
  before?: NormalizedResource;
  after?: NormalizedResource;
}): boolean {
  const { diff } = options;
  if (diff.changeType === "DELETED") {
    return options.notifyOnDelete;
  }

  if (diff.resourceType === "MENU" && options.before && options.after) {
    const delta = Math.abs(
      countMenuItems((options.before.payload as MenuPayload).items) -
        countMenuItems((options.after.payload as MenuPayload).items),
    );
    if (delta >= options.menuItemThreshold) return true;
  }

  if (diff.resourceType === "COLLECTION" && options.before && options.after) {
    const prev = options.before.payload as CollectionPayload;
    const next = options.after.payload as CollectionPayload;
    const baseline = Math.max(prev.productIds.length, prev.sources.length, 1);
    const productDelta = Math.abs(prev.productIds.length - next.productIds.length);
    const sourceChanged =
      stableStringify(prev.sources.map(stripSourceIds)) !==
      stableStringify(next.sources.map(stripSourceIds));
    if (productDelta / baseline >= options.collectionChangePercent / 100) {
      return true;
    }
    if (sourceChanged && options.collectionChangePercent <= 100) {
      const ruleCount = Math.max(prev.sources.length, 1);
      if (1 / ruleCount >= options.collectionChangePercent / 100 || sourceChanged) {
        return productDelta / baseline >= options.collectionChangePercent / 100
          ? true
          : sourceChanged && diff.severity === "HIGH";
      }
    }
  }

  return diff.severity === "HIGH";
}

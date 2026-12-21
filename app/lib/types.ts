export type PlanId = "FREE" | "GUARD" | "GUARD_PRO";

export type SnapshotTrigger =
  | "INITIAL"
  | "DAILY"
  | "WEBHOOK"
  | "MANUAL"
  | "PRE_RESTORE"
  | "MENU_POLL";

export type ResourceType = "COLLECTION" | "MENU" | "REDIRECT";

export type ChangeType = "CREATED" | "UPDATED" | "DELETED";

export type Severity = "LOW" | "MEDIUM" | "HIGH";

export type DiffKind = "added" | "removed" | "changed";

export interface FieldDiff {
  path: string;
  kind: DiffKind;
  before?: unknown;
  after?: unknown;
}

export interface ResourceDiff {
  resourceType: ResourceType;
  shopifyId: string;
  title: string;
  handle?: string | null;
  changeType: ChangeType;
  severity: Severity;
  summary: string;
  fields: FieldDiff[];
}

export interface SnapshotDiff {
  added: ResourceDiff[];
  removed: ResourceDiff[];
  changed: ResourceDiff[];
  unchangedCount: number;
}

export interface CollectionRule {
  column: string;
  relation: string;
  condition: string;
}

export interface CollectionRuleSet {
  appliedDisjunctively: boolean;
  rules: CollectionRule[];
}

export interface NormalizedCondition {
  typename: string;
  inputKey: string | null;
  relation?: string | null;
  values?: unknown;
  value?: unknown;
  matchType?: string | null;
  definitionId?: string | null;
  raw?: Record<string, unknown>;
}

export interface NormalizedSelection {
  productId: string;
  variantIds?: string[];
}

export interface NormalizedSource {
  typename: string;
  id?: string;
  title: string;
  description?: string | null;
  shareable?: boolean;
  targetType?: string | null;
  inclusion?: {
    matchType?: string | null;
    conditions: NormalizedCondition[];
    selections: NormalizedSelection[];
  };
  exclusion?: {
    matchType?: string | null;
    conditions: NormalizedCondition[];
    selections: NormalizedSelection[];
  } | null;
  collectionIds?: string[];
}

export interface CollectionPayload {
  id: string;
  handle: string;
  title: string;
  descriptionHtml: string;
  sortOrder: string;
  templateSuffix: string | null;
  seo: { title: string | null; description: string | null };
  image: { url: string | null; altText: string | null } | null;
  ruleSet: CollectionRuleSet | null;
  sources: NormalizedSource[];
  productIds: string[];
}

export interface MenuItemPayload {
  id?: string;
  title: string;
  type: string;
  url?: string | null;
  resourceId?: string | null;
  tags: string[];
  items: MenuItemPayload[];
}

export interface MenuPayload {
  id: string;
  handle: string;
  title: string;
  items: MenuItemPayload[];
}

export interface RedirectPayload {
  id: string;
  path: string;
  target: string;
}

export type ResourcePayload =
  | CollectionPayload
  | MenuPayload
  | RedirectPayload;

export interface NormalizedResource {
  resourceType: ResourceType;
  shopifyId: string;
  handle: string | null;
  title: string;
  payload: ResourcePayload;
  contentHash: string;
}

export interface SnapshotSummary {
  collections: number;
  menus: number;
  redirects: number;
  truncated: boolean;
  plan: PlanId;
}

export interface AlertSettings {
  emailEnabled: boolean;
  webhookEnabled: boolean;
  notifyOnDelete: boolean;
  menuItemThreshold: number;
  collectionChangePercent: number;
}

export interface PlanLimits {
  id: PlanId;
  name: string;
  maxCollections: number | null;
  maxMenus: number | null;
  snapshotsRetained: number | null;
  retentionDays: number | null;
  automatedSnapshots: boolean;
  webhookSnapshots: boolean;
  restore: boolean;
  emailAlerts: boolean;
  slackAlerts: boolean;
  namedCheckpoints: boolean;
  jsonExport: boolean;
  visualDiff: boolean;
}

export interface GraphqlClient {
  graphql: (
    query: string,
    options?: { variables?: object },
  ) => Promise<Response>;
}

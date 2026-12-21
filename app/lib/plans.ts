import type { PlanId, PlanLimits } from "./types";

export const PLAN_LIMITS: Record<PlanId, PlanLimits> = {
  FREE: {
    id: "FREE",
    name: "Free",
    maxCollections: 25,
    maxMenus: 5,
    snapshotsRetained: 1,
    retentionDays: null,
    automatedSnapshots: false,
    webhookSnapshots: false,
    restore: false,
    emailAlerts: false,
    slackAlerts: false,
    namedCheckpoints: false,
    jsonExport: false,
    visualDiff: true,
  },
  GUARD: {
    id: "GUARD",
    name: "Guard",
    maxCollections: null,
    maxMenus: null,
    snapshotsRetained: null,
    retentionDays: 30,
    automatedSnapshots: true,
    webhookSnapshots: true,
    restore: true,
    emailAlerts: true,
    slackAlerts: false,
    namedCheckpoints: false,
    jsonExport: false,
    visualDiff: true,
  },
  GUARD_PRO: {
    id: "GUARD_PRO",
    name: "Guard Pro",
    maxCollections: null,
    maxMenus: null,
    snapshotsRetained: null,
    retentionDays: 365,
    automatedSnapshots: true,
    webhookSnapshots: true,
    restore: true,
    emailAlerts: true,
    slackAlerts: true,
    namedCheckpoints: true,
    jsonExport: true,
    visualDiff: true,
  },
};

export const PLAN_PRICES = {
  GUARD: { monthly: 14, yearly: 139, trialDays: 7, name: "Guard" },
  GUARD_PRO: { monthly: 29, yearly: 289, trialDays: 7, name: "Guard Pro" },
} as const;

export function isPlanId(value: string | null | undefined): value is PlanId {
  return value === "FREE" || value === "GUARD" || value === "GUARD_PRO";
}

export function planFromSubscriptionName(name: string | null | undefined): PlanId {
  if (!name) return "FREE";
  const normalized = name.trim().toLowerCase();
  if (
    normalized.includes("guard pro") ||
    normalized.includes("guard_pro") ||
    normalized === "pro"
  ) {
    return "GUARD_PRO";
  }
  if (normalized.includes("guard")) {
    return "GUARD";
  }
  return "FREE";
}

export function resolvePlanFromSubscriptions(
  subscriptions: Array<{ name?: string | null; status?: string | null }>,
): PlanId {
  const active = subscriptions.filter((subscription) => {
    const status = (subscription.status || "").toUpperCase();
    return status === "ACTIVE" || status === "ACCEPTED";
  });

  if (active.some((s) => planFromSubscriptionName(s.name) === "GUARD_PRO")) {
    return "GUARD_PRO";
  }
  if (active.some((s) => planFromSubscriptionName(s.name) === "GUARD")) {
    return "GUARD";
  }
  return "FREE";
}

export function getPlanLimits(plan: PlanId): PlanLimits {
  return PLAN_LIMITS[plan];
}

export function assertRestoreAllowed(plan: PlanId): void {
  if (!PLAN_LIMITS[plan].restore) {
    throw new PlanLimitError(
      "1-click restore is available on Guard and Guard Pro. Upgrade to restore this resource.",
    );
  }
}

export function assertNamedCheckpointAllowed(plan: PlanId, label?: string | null) {
  if (label && !PLAN_LIMITS[plan].namedCheckpoints) {
    throw new PlanLimitError(
      "Named checkpoints are a Guard Pro feature.",
    );
  }
}

export function assertExportAllowed(plan: PlanId) {
  if (!PLAN_LIMITS[plan].jsonExport) {
    throw new PlanLimitError("JSON backup export is a Guard Pro feature.");
  }
}

export function applyResourceCaps<T>(
  items: T[],
  max: number | null,
): { items: T[]; truncated: boolean } {
  if (max == null || items.length <= max) {
    return { items, truncated: false };
  }
  return { items: items.slice(0, max), truncated: true };
}

export class PlanLimitError extends Error {
  status = 402;
  constructor(message: string) {
    super(message);
    this.name = "PlanLimitError";
  }
}

export function managedPricingUrl(shopDomain: string, appHandle: string): string {
  const storeHandle = shopDomain.replace(/\.myshopify\.com$/i, "");
  return `https://admin.shopify.com/store/${storeHandle}/charges/${appHandle}/pricing_plans`;
}

export function defaultAlertSettings() {
  return {
    emailEnabled: true,
    webhookEnabled: true,
    notifyOnDelete: true,
    menuItemThreshold: 3,
    collectionChangePercent: 20,
  };
}

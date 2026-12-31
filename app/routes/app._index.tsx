import { useEffect } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { syncShopPlan, pricingPageUrl } from "../services/billing.server";
import {
  ensureInitialSnapshot,
  takeSnapshot,
} from "../services/snapshot.server";
import { getPlanLimits } from "../lib/plans";
import prisma from "../db.server";
import type { GraphqlClient } from "../lib/types";
import "../styles/navguard.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const { plan } = await syncShopPlan(admin as unknown as GraphqlClient, session.shop);
  await ensureInitialSnapshot(
    admin as unknown as GraphqlClient,
    session.shop,
    plan,
  );

  const [snapshots, changes, shop] = await Promise.all([
    prisma.snapshot.findMany({
      where: { shopDomain: session.shop },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.changeEvent.findMany({
      where: { shopDomain: session.shop },
      orderBy: { createdAt: "desc" },
      take: 8,
    }),
    prisma.shop.findUnique({ where: { shopDomain: session.shop } }),
  ]);

  return {
    plan,
    limits: getPlanLimits(plan),
    snapshots,
    changes,
    lastSnapshotAt: shop?.lastSnapshotAt?.toISOString() ?? null,
    pricingUrl: pricingPageUrl(session.shop),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const { plan } = await syncShopPlan(admin as unknown as GraphqlClient, session.shop);
  const form = await request.formData();
  const label = String(form.get("label") || "").trim() || null;

  const result = await takeSnapshot({
    admin: admin as unknown as GraphqlClient,
    shopDomain: session.shop,
    trigger: "MANUAL",
    plan,
    label,
  });

  return { ok: true, snapshotId: result.snapshotId };
};

export default function Dashboard() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();
  const busy = fetcher.state !== "idle";

  useEffect(() => {
    if (fetcher.data?.ok) {
      shopify.toast.show("Snapshot saved");
    }
  }, [fetcher.data?.ok, shopify]);

  return (
    <s-page heading="NavGuard">
      <s-button
        slot="primary-action"
        onClick={() => fetcher.submit({}, { method: "POST" })}
        {...(busy ? { loading: true } : {})}
      >
        Take snapshot now
      </s-button>

      <s-banner tone={data.plan === "FREE" ? "warning" : "success"}>
        Current plan: {data.limits.name}.{" "}
        {data.plan === "FREE"
          ? "Free keeps the latest snapshot and a visual diff preview. Start a 7-day free trial of Guard to unlock 1-click restore, automatic snapshots, and deletion alerts."
          : "Automated snapshots, restore, and alerts are active."}
      </s-banner>

      {data.plan === "FREE" && (
        <s-banner tone="info" heading="Protect this store before something gets deleted">
          <s-paragraph>
            On the free plan, restore is locked and snapshots are manual only.
            Guard adds automatic daily and real-time snapshots, 1-click restore,
            and email alerts when a menu or collection is deleted. Paid plans
            start with a 7-day free trial.
          </s-paragraph>
          <s-button href={data.pricingUrl} target="_top" variant="primary">
            Start 7-day free trial
          </s-button>
        </s-banner>
      )}

      <s-section heading="Storefront protection">
        <s-paragraph>
          NavGuard backs up collections (including smart rules, sources, and
          manual product order), navigation menus up to 3 levels, and URL
          redirects. Last snapshot:{" "}
          {data.lastSnapshotAt
            ? new Date(data.lastSnapshotAt).toLocaleString()
            : "pending"}
          .
        </s-paragraph>
        {data.limits.namedCheckpoints && (
          <fetcher.Form method="post">
            <s-stack direction="inline" gap="base">
              <s-text-field
                name="label"
                label="Named checkpoint"
                placeholder="Before Sidekick / Sale / Import"
              ></s-text-field>
              <s-button type="submit">Save checkpoint</s-button>
            </s-stack>
          </fetcher.Form>
        )}
      </s-section>

      <s-section heading="Recent snapshots">
        {data.snapshots.length === 0 ? (
          <s-paragraph>No snapshots yet. Take the first baseline now.</s-paragraph>
        ) : (
          <s-unordered-list>
            {data.snapshots.map((snapshot) => (
              <s-list-item key={snapshot.id}>
                <s-link href={`/app/snapshots/${snapshot.id}`}>
                  {snapshot.label || snapshot.trigger} ·{" "}
                  {new Date(snapshot.createdAt).toLocaleString()}
                </s-link>
              </s-list-item>
            ))}
          </s-unordered-list>
        )}
      </s-section>

      <s-section heading="Change feed">
        {data.changes.length === 0 ? (
          <s-paragraph>
            No changes recorded yet. After the next edit, NavGuard will list
            added, removed, and modified resources here.
          </s-paragraph>
        ) : (
          <s-unordered-list>
            {data.changes.map((change) => (
              <s-list-item key={change.id}>
                <s-link href={`/app/changes/${change.id}`}>
                  [{change.severity}] {change.changeType} {change.resourceType}{" "}
                  {change.title}
                </s-link>
              </s-list-item>
            ))}
          </s-unordered-list>
        )}
      </s-section>

      <s-section slot="aside" heading="Plan limits">
        <s-paragraph>Collections: {data.limits.maxCollections ?? "Unlimited"}</s-paragraph>
        <s-paragraph>Menus: {data.limits.maxMenus ?? "Unlimited"}</s-paragraph>
        <s-paragraph>
          History:{" "}
          {data.limits.snapshotsRetained
            ? `${data.limits.snapshotsRetained} snapshot`
            : `${data.limits.retentionDays} days`}
        </s-paragraph>
        <s-paragraph>
          Restore: {data.limits.restore ? "Enabled" : "Upgrade required"}
        </s-paragraph>
        {data.plan !== "GUARD_PRO" && (
          <s-button href={data.pricingUrl} target="_top">
            Upgrade plan
          </s-button>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

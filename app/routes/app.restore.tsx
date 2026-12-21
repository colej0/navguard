import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, useActionData, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { getPlanLimits } from "../lib/plans";
import { restoreResource } from "../services/restore.server";
import { pricingPageUrl, syncShopPlan } from "../services/billing.server";
import type { GraphqlClient, ResourceType } from "../lib/types";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const { plan } = await syncShopPlan(
    admin as unknown as GraphqlClient,
    session.shop,
  );
  const url = new URL(request.url);
  const snapshots = await prisma.snapshot.findMany({
    where: { shopDomain: session.shop },
    orderBy: { createdAt: "desc" },
  });
  const snapshotId = url.searchParams.get("snapshotId") || snapshots[0]?.id;
  const resources = snapshotId
    ? await prisma.resourceVersion.findMany({
        where: { snapshotId, shopDomain: session.shop },
        orderBy: [{ resourceType: "asc" }, { title: "asc" }],
      })
    : [];
  const logs = await prisma.restoreLog.findMany({
    where: { shopDomain: session.shop },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  return {
    plan,
    limits: getPlanLimits(plan),
    snapshots,
    snapshotId,
    resources,
    logs,
    selectedType: url.searchParams.get("resourceType"),
    selectedId: url.searchParams.get("shopifyId"),
    pricingUrl: pricingPageUrl(session.shop),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const { plan } = await syncShopPlan(
    admin as unknown as GraphqlClient,
    session.shop,
  );
  const form = await request.formData();
  const confirm = String(form.get("confirm") || "");
  if (confirm !== "RESTORE") {
    return { ok: false, error: "Type RESTORE to confirm this surgical restore." };
  }

  try {
    const result = await restoreResource({
      admin: admin as unknown as GraphqlClient,
      shopDomain: session.shop,
      plan,
      snapshotId: String(form.get("snapshotId")),
      resourceType: String(form.get("resourceType")) as ResourceType,
      shopifyId: String(form.get("shopifyId")),
    });
    return { ok: true, preRestoreId: result.preRestoreId };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Restore failed",
    };
  }
};

export default function RestorePage() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <s-page heading="1-click restore">
      {!data.limits.restore && (
        <s-banner tone="warning">
          Restore is available on Guard and Guard Pro.{" "}
          <s-link href={data.pricingUrl} target="_top">
            Upgrade
          </s-link>
        </s-banner>
      )}
      {actionData?.error && <s-banner tone="critical">{actionData.error}</s-banner>}
      {actionData?.ok && (
        <s-banner tone="success">
          Restore completed. A pre-restore checkpoint was saved so you can undo
          this change.
        </s-banner>
      )}

      <s-section heading="Choose a resource">
        <Form method="get">
          <label>
            Snapshot
            <select name="snapshotId" defaultValue={data.snapshotId || ""}>
              {data.snapshots.map((snapshot) => (
                <option key={snapshot.id} value={snapshot.id}>
                  {snapshot.label || snapshot.trigger} ·{" "}
                  {new Date(snapshot.createdAt).toLocaleString()}
                </option>
              ))}
            </select>
          </label>
          <s-button type="submit">Load resources</s-button>
        </Form>

        <s-unordered-list>
          {data.resources.map((resource) => (
            <s-list-item key={resource.id}>
              {resource.resourceType}: {resource.title}{" "}
              <s-link
                href={`/app/restore?snapshotId=${data.snapshotId}&resourceType=${resource.resourceType}&shopifyId=${encodeURIComponent(resource.shopifyId)}`}
              >
                Select
              </s-link>
            </s-list-item>
          ))}
        </s-unordered-list>
      </s-section>

      {data.selectedType && data.selectedId && data.snapshotId && (
        <s-section heading="Safety confirmation">
          <s-paragraph>
            NavGuard will take a Pre-Restore Checkpoint, then restore{" "}
            {data.selectedType} {data.selectedId} from the selected snapshot.
            Collections restore metadata, sources/rules, membership, and manual
            product order. Menus restore the full 3-level tree. Redirects are
            recreated or updated.
          </s-paragraph>
          <Form method="post">
            <input type="hidden" name="snapshotId" value={data.snapshotId} />
            <input type="hidden" name="resourceType" value={data.selectedType} />
            <input type="hidden" name="shopifyId" value={data.selectedId} />
            <s-text-field
              name="confirm"
              label='Type RESTORE to confirm'
            ></s-text-field>
            <s-button
              type="submit"
              variant="primary"
              {...(!data.limits.restore ? { disabled: true } : {})}
            >
              Restore now
            </s-button>
          </Form>
        </s-section>
      )}

      <s-section heading="Restore audit log">
        {data.logs.length === 0 ? (
          <s-paragraph>No restores have been run yet.</s-paragraph>
        ) : (
          <s-unordered-list>
            {data.logs.map((log) => (
              <s-list-item key={log.id}>
                {new Date(log.createdAt).toLocaleString()} · {log.status} ·{" "}
                {log.resourceType} {log.title}
              </s-list-item>
            ))}
          </s-unordered-list>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

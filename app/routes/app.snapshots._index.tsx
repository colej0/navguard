import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { getPlanLimits } from "../lib/plans";
import { shopPlan } from "../services/shop.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = await prisma.shop.findUnique({
    where: { shopDomain: session.shop },
  });
  const snapshots = await prisma.snapshot.findMany({
    where: { shopDomain: session.shop },
    orderBy: { createdAt: "desc" },
  });
  const limits = getPlanLimits(shopPlan(shop?.plan));
  return {
    snapshots,
    limits,
    canExport: limits.jsonExport,
  };
};

export default function SnapshotsPage() {
  const { snapshots, limits, canExport } = useLoaderData<typeof loader>();

  return (
    <s-page heading="Snapshots">
      <s-section heading="Version history">
        <s-paragraph>
          {limits.snapshotsRetained
            ? "Free retains the latest snapshot only."
            : `History is kept for ${limits.retentionDays} days.`}
        </s-paragraph>
        {snapshots.length === 0 ? (
          <s-paragraph>No snapshots stored yet.</s-paragraph>
        ) : (
          <s-unordered-list>
            {snapshots.map((snapshot) => {
              const summary = JSON.parse(snapshot.summaryJson) as {
                collections: number;
                menus: number;
                redirects: number;
              };
              return (
                <s-list-item key={snapshot.id}>
                  <s-link href={`/app/snapshots/${snapshot.id}`}>
                    {snapshot.label || snapshot.trigger}
                  </s-link>{" "}
                  · {new Date(snapshot.createdAt).toLocaleString()} ·{" "}
                  {summary.collections} collections, {summary.menus} menus,{" "}
                  {summary.redirects} redirects
                  {canExport && (
                    <>
                      {" "}
                      <s-link href={`/app/export?snapshotId=${snapshot.id}`}>
                        Export JSON
                      </s-link>
                    </>
                  )}
                </s-list-item>
              );
            })}
          </s-unordered-list>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

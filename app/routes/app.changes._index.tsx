import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { Form, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { DiffView } from "../components/DiffView";
import { diffSnapshots } from "../lib/diff";
import {
  fetchLiveResources,
  loadSnapshotResources,
} from "../services/snapshot.server";
import { shopPlan } from "../services/shop.server";
import type { GraphqlClient } from "../lib/types";
import "../styles/navguard.css";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const leftId = url.searchParams.get("left");
  const rightId = url.searchParams.get("right") || "live";

  const snapshots = await prisma.snapshot.findMany({
    where: { shopDomain: session.shop },
    orderBy: { createdAt: "desc" },
  });
  const changes = await prisma.changeEvent.findMany({
    where: { shopDomain: session.shop },
    orderBy: { createdAt: "desc" },
    take: 50,
  });

  let diff = null;
  if (leftId) {
    const left = snapshots.find((snapshot) => snapshot.id === leftId);
    if (left) {
      const leftResources = await loadSnapshotResources(left.id);
      let rightResources;
      if (rightId === "live") {
        const shop = await prisma.shop.findUnique({
          where: { shopDomain: session.shop },
        });
        rightResources = (
          await fetchLiveResources(
            admin as unknown as GraphqlClient,
            shopPlan(shop?.plan),
          )
        ).resources;
      } else {
        rightResources = await loadSnapshotResources(rightId);
      }
      diff = diffSnapshots(leftResources, rightResources);
    }
  }

  return { snapshots, changes, diff, leftId, rightId };
};

export default function ChangesPage() {
  const { snapshots, changes, diff, leftId, rightId } =
    useLoaderData<typeof loader>();

  return (
    <s-page heading="Changes & visual diff">
      <s-section heading="Compare snapshots">
        <Form method="get">
          <s-stack direction="inline" gap="base">
            <label>
              From
              <select name="left" defaultValue={leftId || snapshots[1]?.id || snapshots[0]?.id}>
                {snapshots.map((snapshot) => (
                  <option key={snapshot.id} value={snapshot.id}>
                    {snapshot.label || snapshot.trigger} ·{" "}
                    {new Date(snapshot.createdAt).toLocaleString()}
                  </option>
                ))}
              </select>
            </label>
            <label>
              To
              <select name="right" defaultValue={rightId}>
                <option value="live">Live store</option>
                {snapshots.map((snapshot) => (
                  <option key={snapshot.id} value={snapshot.id}>
                    {snapshot.label || snapshot.trigger} ·{" "}
                    {new Date(snapshot.createdAt).toLocaleString()}
                  </option>
                ))}
              </select>
            </label>
            <s-button type="submit">Compare</s-button>
          </s-stack>
        </Form>
        {diff && <DiffView diff={diff} />}
      </s-section>

      <s-section heading="Change feed">
        {changes.length === 0 ? (
          <s-paragraph>No recorded changes yet.</s-paragraph>
        ) : (
          <s-unordered-list>
            {changes.map((change) => (
              <s-list-item key={change.id}>
                <s-link href={`/app/changes/${change.id}`}>
                  {new Date(change.createdAt).toLocaleString()} · {change.severity}{" "}
                  · {change.changeType} {change.title}
                </s-link>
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

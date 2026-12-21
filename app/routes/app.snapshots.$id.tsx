import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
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

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const snapshot = await prisma.snapshot.findFirst({
    where: { id: params.id, shopDomain: session.shop },
  });
  if (!snapshot) {
    throw new Response("Snapshot not found", { status: 404 });
  }

  const shop = await prisma.shop.findUnique({
    where: { shopDomain: session.shop },
  });
  const resources = await loadSnapshotResources(snapshot.id);
  const live = await fetchLiveResources(
    admin as unknown as GraphqlClient,
    shopPlan(shop?.plan),
  );
  const diff = diffSnapshots(resources, live.resources);

  return {
    snapshot: {
      ...snapshot,
      createdAt: snapshot.createdAt.toISOString(),
    },
    resources: resources.map((resource) => ({
      resourceType: resource.resourceType,
      shopifyId: resource.shopifyId,
      title: resource.title,
      handle: resource.handle,
    })),
    diff,
  };
};

export default function SnapshotDetail() {
  const { snapshot, resources, diff } = useLoaderData<typeof loader>();

  return (
    <s-page heading={snapshot.label || `Snapshot ${snapshot.trigger}`}>
      <s-section heading="Compared with the live store">
        <s-paragraph>
          Taken {new Date(snapshot.createdAt).toLocaleString()} via{" "}
          {snapshot.trigger}.
        </s-paragraph>
        <DiffView diff={diff} />
      </s-section>
      <s-section heading="Resources in this snapshot">
        <s-unordered-list>
          {resources.map((resource) => (
            <s-list-item key={`${resource.resourceType}-${resource.shopifyId}`}>
              {resource.resourceType}: {resource.title}{" "}
              <s-link
                href={`/app/restore?snapshotId=${snapshot.id}&resourceType=${resource.resourceType}&shopifyId=${encodeURIComponent(resource.shopifyId)}`}
              >
                Restore
              </s-link>
            </s-list-item>
          ))}
        </s-unordered-list>
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

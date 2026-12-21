import type { LoaderFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import { assertExportAllowed } from "../lib/plans";
import { decodePayload } from "../lib/payload";
import { shopPlan } from "../services/shop.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = await prisma.shop.findUnique({
    where: { shopDomain: session.shop },
  });
  const plan = shopPlan(shop?.plan);
  assertExportAllowed(plan);

  const url = new URL(request.url);
  const snapshotId =
    url.searchParams.get("snapshotId") ||
    (
      await prisma.snapshot.findFirst({
        where: { shopDomain: session.shop },
        orderBy: { createdAt: "desc" },
      })
    )?.id;

  if (!snapshotId) {
    throw new Response("No snapshot to export", { status: 404 });
  }

  const snapshot = await prisma.snapshot.findFirst({
    where: { id: snapshotId, shopDomain: session.shop },
  });
  if (!snapshot) {
    throw new Response("Snapshot not found", { status: 404 });
  }

  const resources = await prisma.resourceVersion.findMany({
    where: { snapshotId },
  });

  const body = {
    shop: session.shop,
    snapshot: {
      id: snapshot.id,
      trigger: snapshot.trigger,
      label: snapshot.label,
      createdAt: snapshot.createdAt,
      summary: JSON.parse(snapshot.summaryJson),
    },
    resources: resources.map((resource) => ({
      resourceType: resource.resourceType,
      shopifyId: resource.shopifyId,
      handle: resource.handle,
      title: resource.title,
      payload: decodePayload(resource.payloadJson),
    })),
  };

  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="navguard-${snapshot.id}.json"`,
    },
  });
};

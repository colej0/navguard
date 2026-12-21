import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import {
  classifyWebhookTopic,
  handleComplianceWebhook,
  handleResourceWebhook,
  handleUninstall,
} from "../services/webhooks.server";
import prisma from "../db.server";
import type { GraphqlClient } from "./types";

export async function handleShopifyWebhook({ request }: ActionFunctionArgs) {
  const { shop, topic, payload, session, admin } =
    await authenticate.webhook(request);

  const classified = classifyWebhookTopic(topic);

  if (classified.kind === "uninstall") {
    await handleUninstall(shop);
    return new Response();
  }

  if (classified.kind === "scopes") {
    const current = (payload as { current?: string[] }).current;
    if (session && current) {
      await prisma.session.update({
        where: { id: session.id },
        data: { scope: current.toString() },
      });
    }
    return new Response();
  }

  if (classified.kind === "compliance") {
    await handleComplianceWebhook(topic, shop);
    return new Response();
  }

  if (classified.kind === "collection" || classified.kind === "menu") {
    await handleResourceWebhook({
      shopDomain: shop,
      topic,
      payload: payload as Record<string, unknown>,
      admin: (admin as unknown as GraphqlClient) ?? null,
    });
    return new Response();
  }

  return new Response();
}

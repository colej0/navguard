import type { ActionFunctionArgs } from "react-router";
import { handleShopifyWebhook } from "../lib/webhook-route.server";

export const action = async (args: ActionFunctionArgs) => {
  return handleShopifyWebhook(args);
};

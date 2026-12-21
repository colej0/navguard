import {
  APP_SUBSCRIPTION_CREATE,
  CURRENT_INSTALLATION_QUERY,
} from "../lib/graphql-queries";
import {
  PLAN_PRICES,
  managedPricingUrl,
  resolvePlanFromSubscriptions,
} from "../lib/plans";
import type { GraphqlClient, PlanId } from "../lib/types";
import { adminGraphql, userErrorsMessage } from "./admin.server";
import { ensureShop, shopPlan } from "./shop.server";
import prisma from "../db.server";

export async function syncShopPlan(
  admin: GraphqlClient,
  shopDomain: string,
): Promise<{ plan: PlanId; email: string | null }> {
  await ensureShop(shopDomain);

  if (process.env.PLAN_OVERRIDE) {
    const plan = shopPlan(process.env.PLAN_OVERRIDE);
    await prisma.shop.update({
      where: { shopDomain },
      data: { plan },
    });
    return { plan, email: null };
  }

  const data = await adminGraphql<{
    currentAppInstallation: {
      activeSubscriptions: Array<{ name: string; status: string }>;
    };
    shop: { email?: string | null; contactEmail?: string | null };
  }>(admin, CURRENT_INSTALLATION_QUERY);

  const plan = resolvePlanFromSubscriptions(
    data.currentAppInstallation.activeSubscriptions || [],
  );

  const email = data.shop.contactEmail || data.shop.email || null;

  await prisma.shop.update({
    where: { shopDomain },
    data: {
      plan,
      alertEmail: email ?? undefined,
    },
  });

  return { plan, email };
}

export function pricingPageUrl(shopDomain: string): string {
  return managedPricingUrl(
    shopDomain,
    process.env.SHOPIFY_APP_HANDLE || "navguard",
  );
}

export async function createBillingSubscription(options: {
  admin: GraphqlClient;
  plan: "GUARD" | "GUARD_PRO";
  interval: "monthly" | "yearly";
  returnUrl: string;
  test?: boolean;
}): Promise<string> {
  const pricing = PLAN_PRICES[options.plan];
  const amount =
    options.interval === "yearly" ? pricing.yearly : pricing.monthly;

  const data = await adminGraphql<{
    appSubscriptionCreate: {
      confirmationUrl?: string | null;
      userErrors: Array<{ message: string }>;
    };
  }>(options.admin, APP_SUBSCRIPTION_CREATE, {
    name: pricing.name,
    returnUrl: options.returnUrl,
    trialDays: pricing.trialDays,
    test: options.test ?? process.env.NODE_ENV !== "production",
    lineItems: [
      {
        plan: {
          appRecurringPricingDetails: {
            price: { amount, currencyCode: "USD" },
            interval: options.interval === "yearly" ? "ANNUAL" : "EVERY_30_DAYS",
          },
        },
      },
    ],
  });

  const error = userErrorsMessage(data.appSubscriptionCreate.userErrors);
  if (error) {
    throw new Error(error);
  }
  if (!data.appSubscriptionCreate.confirmationUrl) {
    throw new Error("Shopify did not return a billing confirmation URL");
  }
  return data.appSubscriptionCreate.confirmationUrl;
}

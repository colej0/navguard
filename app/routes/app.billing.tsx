import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { Form, redirect, useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import {
  createBillingSubscription,
  pricingPageUrl,
  syncShopPlan,
} from "../services/billing.server";
import { PLAN_PRICES, getPlanLimits } from "../lib/plans";
import type { GraphqlClient } from "../lib/types";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const { plan } = await syncShopPlan(
    admin as unknown as GraphqlClient,
    session.shop,
  );
  return {
    plan,
    limits: getPlanLimits(plan),
    pricingUrl: pricingPageUrl(session.shop),
    billingMode: process.env.BILLING_MODE || "managed",
    prices: PLAN_PRICES,
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const form = await request.formData();
  const plan = String(form.get("plan")) as "GUARD" | "GUARD_PRO";
  const interval = String(form.get("interval")) as "monthly" | "yearly";

  if ((process.env.BILLING_MODE || "managed") === "managed") {
    throw redirect(pricingPageUrl(session.shop), { target: "_top" } as never);
  }

  const confirmationUrl = await createBillingSubscription({
    admin: admin as unknown as GraphqlClient,
    plan,
    interval,
    returnUrl: `${process.env.SHOPIFY_APP_URL}/app/billing`,
  });

  throw redirect(confirmationUrl, { target: "_top" } as never);
};

export default function BillingPage() {
  const data = useLoaderData<typeof loader>();

  return (
    <s-page heading="Plans">
      <s-section heading={`Current plan: ${data.limits.name}`}>
        <s-paragraph>
          NavGuard uses Shopify App Pricing (Managed Pricing). Plans are billed
          by Shopify, with a 7-day trial on paid tiers.
        </s-paragraph>
        <s-button href={data.pricingUrl} target="_top" variant="primary">
          Open Shopify plan selection
        </s-button>
      </s-section>

      <s-section heading="Free — $0">
        <s-paragraph>
          Manual snapshots, last snapshot retained, up to 25 collections and 5
          menus, visual diff preview.
        </s-paragraph>
      </s-section>
      <s-section heading={`Guard — $${data.prices.GUARD.monthly}/mo or $${data.prices.GUARD.yearly}/yr`}>
        <s-paragraph>
          Unlimited collections, menus, and redirects. Daily and real-time
          snapshots, visual diff, 1-click restore, email alerts, 30-day history.
        </s-paragraph>
      </s-section>
      <s-section heading={`Guard Pro — $${data.prices.GUARD_PRO.monthly}/mo or $${data.prices.GUARD_PRO.yearly}/yr`}>
        <s-paragraph>
          Everything in Guard plus 365-day history, named checkpoints, Slack or
          custom webhook alerts, and JSON export.
        </s-paragraph>
      </s-section>

      {data.billingMode === "billing_api" && (
        <s-section heading="Billing API checkout">
          <Form method="post">
            <input type="hidden" name="plan" value="GUARD" />
            <input type="hidden" name="interval" value="monthly" />
            <s-button type="submit">Start Guard monthly trial</s-button>
          </Form>
          <Form method="post">
            <input type="hidden" name="plan" value="GUARD_PRO" />
            <input type="hidden" name="interval" value="monthly" />
            <s-button type="submit">Start Guard Pro monthly trial</s-button>
          </Form>
        </s-section>
      )}
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

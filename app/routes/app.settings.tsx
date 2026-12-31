import { LegalLinks } from "../components/LegalLinks";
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
import { parseAlertSettings, shopPlan } from "../services/shop.server";
import { syncShopPlan } from "../services/billing.server";
import type { GraphqlClient } from "../lib/types";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const { plan } = await syncShopPlan(
    admin as unknown as GraphqlClient,
    session.shop,
  );
  const shop = await prisma.shop.findUnique({
    where: { shopDomain: session.shop },
  });
  return {
    plan,
    limits: getPlanLimits(plan),
    alertEmail: shop?.alertEmail || "",
    alertWebhookUrl: shop?.alertWebhookUrl || "",
    settings: parseAlertSettings(shop?.alertSettingsJson),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = await prisma.shop.findUnique({
    where: { shopDomain: session.shop },
  });
  const plan = shopPlan(shop?.plan);
  const limits = getPlanLimits(plan);
  const form = await request.formData();

  const settings = {
    emailEnabled: form.get("emailEnabled") === "on",
    webhookEnabled: form.get("webhookEnabled") === "on",
    notifyOnDelete: form.get("notifyOnDelete") === "on",
    menuItemThreshold: Number(form.get("menuItemThreshold") || 3),
    collectionChangePercent: Number(form.get("collectionChangePercent") || 20),
  };

  await prisma.shop.update({
    where: { shopDomain: session.shop },
    data: {
      alertEmail: String(form.get("alertEmail") || "") || null,
      alertWebhookUrl: limits.slackAlerts
        ? String(form.get("alertWebhookUrl") || "") || null
        : shop?.alertWebhookUrl,
      alertSettingsJson: JSON.stringify(settings),
    },
  });

  return { ok: true };
};

export default function SettingsPage() {
  const data = useLoaderData<typeof loader>();
  const actionData = useActionData<typeof action>();

  return (
    <s-page heading="Alert settings">
      {actionData?.ok && <s-banner tone="success">Settings saved.</s-banner>}
      <s-section heading="Change alerts">
        {!data.limits.emailAlerts && (
          <s-banner tone="warning">
            Email alerts are included with Guard and Guard Pro.
          </s-banner>
        )}
        <Form method="post">
          <s-stack direction="block" gap="base">
            <s-text-field
              name="alertEmail"
              label="Alert email"
              value={data.alertEmail}
            ></s-text-field>
            <label>
              <input
                type="checkbox"
                name="emailEnabled"
                defaultChecked={data.settings.emailEnabled}
              />{" "}
              Send email alerts
            </label>
            <label>
              <input
                type="checkbox"
                name="notifyOnDelete"
                defaultChecked={data.settings.notifyOnDelete}
              />{" "}
              Alert when a collection or menu is deleted
            </label>
            <s-text-field
              name="menuItemThreshold"
              label="Alert when this many menu items change"
              value={String(data.settings.menuItemThreshold)}
            ></s-text-field>
            <s-text-field
              name="collectionChangePercent"
              label="Alert when this percent of a collection changes"
              value={String(data.settings.collectionChangePercent)}
            ></s-text-field>
            {data.limits.slackAlerts ? (
              <>
                <s-text-field
                  name="alertWebhookUrl"
                  label="Slack or custom webhook URL"
                  value={data.alertWebhookUrl}
                ></s-text-field>
                <label>
                  <input
                    type="checkbox"
                    name="webhookEnabled"
                    defaultChecked={data.settings.webhookEnabled}
                  />{" "}
                  Send Slack / webhook alerts
                </label>
              </>
            ) : (
              <s-paragraph>
                Slack and custom webhook alerts are a Guard Pro feature.
              </s-paragraph>
            )}
            <s-button type="submit" variant="primary">
              Save settings
            </s-button>
          </s-stack>
        </Form>
      </s-section>
      <s-section heading="Legal">
        <LegalLinks embedded />
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

import prisma from "../db.server";
import { shouldSendAlert } from "../lib/diff";
import { getPlanLimits } from "../lib/plans";
import type { NormalizedResource, PlanId, ResourceDiff } from "../lib/types";
import { parseAlertSettings, shopPlan } from "./shop.server";

export async function sendChangeAlerts(options: {
  shopDomain: string;
  plan: PlanId;
  diffs: ResourceDiff[];
  beforeById: Map<string, NormalizedResource>;
  afterById: Map<string, NormalizedResource>;
  appUrl: string;
}): Promise<number> {
  const limits = getPlanLimits(options.plan);
  if (!limits.emailAlerts && !limits.slackAlerts) {
    return 0;
  }

  const shop = await prisma.shop.findUnique({
    where: { shopDomain: options.shopDomain },
  });
  if (!shop) return 0;

  const settings = parseAlertSettings(shop.alertSettingsJson);
  const alertable = options.diffs.filter((diff) =>
    shouldSendAlert({
      diff,
      notifyOnDelete: settings.notifyOnDelete,
      menuItemThreshold: settings.menuItemThreshold,
      collectionChangePercent: settings.collectionChangePercent,
      before: options.beforeById.get(`${diff.resourceType}:${diff.shopifyId}`),
      after: options.afterById.get(`${diff.resourceType}:${diff.shopifyId}`),
    }),
  );

  if (alertable.length === 0) return 0;

  const deepLink = `${options.appUrl.replace(/\/$/, "")}/app/changes`;
  const subject =
    alertable.length === 1
      ? `NavGuard: ${alertable[0].summary}`
      : `NavGuard: ${alertable.length} storefront changes detected`;
  const text = [
    `NavGuard detected changes on ${options.shopDomain}:`,
    "",
    ...alertable.map((diff) => `- ${diff.summary}`),
    "",
    `Review and restore: ${deepLink}`,
  ].join("\n");

  let sent = 0;

  if (limits.emailAlerts && settings.emailEnabled && shop.alertEmail) {
    const emailed = await sendResendEmail({
      to: shop.alertEmail,
      subject,
      text,
    });
    if (emailed) sent += 1;
  }

  if (
    limits.slackAlerts &&
    settings.webhookEnabled &&
    shop.alertWebhookUrl
  ) {
    const posted = await postAlertWebhook(shop.alertWebhookUrl, {
      text: `${subject}\n${text}`,
      shop: options.shopDomain,
      changes: alertable,
      deepLink,
    });
    if (posted) sent += 1;
  }

  if (sent > 0) {
    await prisma.changeEvent.updateMany({
      where: {
        shopDomain: options.shopDomain,
        alertSentAt: null,
        createdAt: { gte: new Date(Date.now() - 5 * 60 * 1000) },
      },
      data: { alertSentAt: new Date() },
    });
  }

  return sent;
}

export async function sendResendEmail(options: {
  to: string;
  subject: string;
  text: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    console.info("RESEND_API_KEY unset; skipping email alert");
    return false;
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM_EMAIL || "NavGuard <alerts@maildnscheck.com>",
      to: [options.to],
      subject: options.subject,
      text: options.text,
    }),
  });

  if (!response.ok) {
    console.error("Resend alert failed", response.status, await response.text());
    return false;
  }
  return true;
}

export async function postAlertWebhook(
  url: string,
  payload: unknown,
): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    return response.ok;
  } catch (error) {
    console.error("Alert webhook failed", error);
    return false;
  }
}

export function currentPlan(plan: string): PlanId {
  return shopPlan(plan);
}

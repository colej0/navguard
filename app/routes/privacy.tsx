import type { LoaderFunctionArgs, MetaFunction } from "react-router";
import "../styles/navguard.css";

export const meta: MetaFunction = () => [
  { title: "Privacy Policy · NavGuard" },
];

export const loader = async ({ request }: LoaderFunctionArgs) => {
  void request;
  return {
    supportEmail: process.env.SUPPORT_EMAIL || "linewire@mail.grokbot.com",
  };
};

export default function PrivacyPage() {
  const supportEmail = process.env.SUPPORT_EMAIL || "linewire@mail.grokbot.com";

  return (
    <main className="public-page">
      <h1>NavGuard Privacy Policy</h1>
      <p className="muted">Last updated: December 21, 2026</p>
      <p>
        NavGuard — Menu & Collection Backup (“NavGuard”, “we”) is a Shopify
        embedded app that stores backups of a merchant’s collections, navigation
        menus, and URL redirects. This policy explains what we collect and why.
      </p>

      <h2>Data we store</h2>
      <ul>
        <li>Shop domain and install/uninstall timestamps</li>
        <li>Shopify session tokens required to call the Admin GraphQL API</li>
        <li>
          Snapshots of collections (title, handle, description, SEO, image URL,
          sort order, sources/rules, product IDs), menus (title, handle, nested
          items), and URL redirects (path and target)
        </li>
        <li>Change events, restore audit logs, and alert settings</li>
        <li>Merchant alert email address, if provided</li>
      </ul>

      <h2>Data we do not store</h2>
      <p>
        NavGuard does not request or store customer personal data, orders,
        payment data, or Protected Customer Data. We do not use customer
        webhooks except to acknowledge Shopify’s mandatory compliance topics.
      </p>

      <h2>How we use data</h2>
      <p>
        We use stored snapshots to show visual diffs, send optional change
        alerts, and restore collections, menus, or redirects when a merchant
        asks. Alert emails are sent through Resend when an API key is
        configured. Guard Pro shops may also send alerts to a merchant-supplied
        Slack or custom webhook URL.
      </p>

      <h2>Retention</h2>
      <p>
        Free shops keep the latest snapshot. Guard keeps 30 days of history.
        Guard Pro keeps 365 days. When a merchant uninstalls, scheduled jobs
        stop. Shopify’s <code>shop/redact</code> webhook deletes snapshots,
        diffs, restore logs, sessions, and shop records.
      </p>

      <h2>Sharing</h2>
      <p>
        We do not sell merchant data. Subprocessors are limited to hosting,
        database, and email delivery providers needed to operate the app.
      </p>

      <h2>Contact</h2>
      <p>
        Privacy questions: <a href={`mailto:${supportEmail}`}>{supportEmail}</a>
      </p>
    </main>
  );
}

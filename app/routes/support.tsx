import { LegalLinks } from "../components/LegalLinks";
import type { MetaFunction } from "react-router";
import "../styles/navguard.css";

export const meta: MetaFunction = () => [{ title: "Support & FAQ · NavGuard" }];

export default function SupportPage() {
  const supportEmail = process.env.SUPPORT_EMAIL || "linewire@mail.grokbot.com";

  return (
    <main className="public-page">
      <h1>NavGuard Support & FAQ</h1>
      <p>
        Email <a href={`mailto:${supportEmail}`}>{supportEmail}</a> and include
        your shop domain. We reply within one business day.
      </p>

      <h2>What does NavGuard back up?</h2>
      <p>
        Collections (including sources/smart rules, sort order, and manual
        product order), navigation menus up to three levels, and URL redirects.
        Products, themes, orders, and customers are out of scope.
      </p>

      <h2>How do I restore a deleted menu or collection?</h2>
      <p>
        Open NavGuard in Shopify Admin, go to Restore, pick a snapshot and
        resource, then type RESTORE to confirm. NavGuard saves a pre-restore
        checkpoint first so the restore itself can be undone.
      </p>

      <h2>Why didn’t I get a menu webhook alert?</h2>
      <p>
        Collection changes arrive through Shopify webhooks. Shopify Admin API
        2026-10 does not publish menu webhook topics, so NavGuard also polls
        menus on the scheduled runner and diffs them against the last snapshot.
      </p>

      <h2>Which plan do I need for restore?</h2>
      <p>
        Free includes manual snapshots and a visual diff preview. Guard ($14/mo
        or $139/yr) adds automation, restore, and email alerts. Guard Pro
        ($29/mo or $289/yr) adds 365-day history, named checkpoints, Slack
        alerts, and JSON export.
      </p>

      <h2>Do you store customer data?</h2>
      <p>
        No. See the <a href="/privacy">Privacy Policy</a>.
      </p>
      <div style={{ marginTop: 24 }}><LegalLinks /></div>
    </main>
  );
}

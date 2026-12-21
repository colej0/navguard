import type { HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useLoaderData } from "react-router";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import prisma from "../db.server";
import type { ResourceDiff } from "../lib/types";
import "../styles/navguard.css";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const change = await prisma.changeEvent.findFirst({
    where: { id: params.id, shopDomain: session.shop },
  });
  if (!change) {
    throw new Response("Change not found", { status: 404 });
  }
  return {
    change: {
      ...change,
      createdAt: change.createdAt.toISOString(),
      diff: JSON.parse(change.diffJson) as ResourceDiff,
    },
  };
};

export default function ChangeDetail() {
  const { change } = useLoaderData<typeof loader>();
  const diff = change.diff;

  return (
    <s-page heading={diff.summary}>
      <s-section heading="Field-level diff">
        <s-paragraph>
          {change.resourceType} · {change.changeType} · {change.severity} ·{" "}
          {new Date(change.createdAt).toLocaleString()}
        </s-paragraph>
        {diff.fields.map((field) => (
          <div
            key={`${field.path}-${field.kind}`}
            className={
              field.kind === "added"
                ? "diff-added"
                : field.kind === "removed"
                  ? "diff-removed"
                  : "diff-changed"
            }
          >
            <div className="diff-path">
              {field.kind} · {field.path}
            </div>
            {field.before !== undefined && (
              <div className="mono">{JSON.stringify(field.before, null, 2)}</div>
            )}
            {field.after !== undefined && (
              <div className="mono">{JSON.stringify(field.after, null, 2)}</div>
            )}
          </div>
        ))}
        {change.snapshotId && (
          <s-link
            href={`/app/restore?snapshotId=${change.snapshotId}&resourceType=${change.resourceType}&shopifyId=${encodeURIComponent(change.shopifyId)}`}
          >
            Restore this resource from the snapshot taken after the change
          </s-link>
        )}
      </s-section>
    </s-page>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};

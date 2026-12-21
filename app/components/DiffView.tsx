import type { FieldDiff, ResourceDiff, SnapshotDiff } from "../lib/types";

function FieldRow({ field }: { field: FieldDiff }) {
  const className =
    field.kind === "added"
      ? "diff-added"
      : field.kind === "removed"
        ? "diff-removed"
        : "diff-changed";

  return (
    <div className={className}>
      <div className="diff-path">
        {field.kind} · {field.path}
      </div>
      {field.before !== undefined && (
        <div className="mono">before: {JSON.stringify(field.before, null, 2)}</div>
      )}
      {field.after !== undefined && (
        <div className="mono">after: {JSON.stringify(field.after, null, 2)}</div>
      )}
    </div>
  );
}

function ResourceBlock({ diff }: { diff: ResourceDiff }) {
  return (
    <s-box padding="base" borderWidth="base" borderRadius="base">
      <s-heading>
        {diff.changeType} · {diff.resourceType} · {diff.title}
      </s-heading>
      <s-paragraph>{diff.summary}</s-paragraph>
      {diff.fields.map((field) => (
        <FieldRow key={`${diff.shopifyId}-${field.path}-${field.kind}`} field={field} />
      ))}
    </s-box>
  );
}

export function DiffView({ diff }: { diff: SnapshotDiff }) {
  const empty =
    diff.added.length + diff.removed.length + diff.changed.length === 0;

  if (empty) {
    return (
      <s-banner tone="success">
        No field-level differences. {diff.unchangedCount} resources match.
      </s-banner>
    );
  }

  return (
    <s-stack direction="block" gap="base">
      <s-paragraph>
        {diff.added.length} added · {diff.removed.length} removed ·{" "}
        {diff.changed.length} changed · {diff.unchangedCount} unchanged
      </s-paragraph>
      {diff.removed.map((item) => (
        <ResourceBlock key={`removed-${item.shopifyId}`} diff={item} />
      ))}
      {diff.changed.map((item) => (
        <ResourceBlock key={`changed-${item.shopifyId}`} diff={item} />
      ))}
      {diff.added.map((item) => (
        <ResourceBlock key={`added-${item.shopifyId}`} diff={item} />
      ))}
    </s-stack>
  );
}

import type { GraphqlClient } from "../lib/types";

export class GraphqlRequestError extends Error {
  constructor(
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "GraphqlRequestError";
  }
}

export async function adminGraphql<T>(
  admin: GraphqlClient,
  query: string,
  variables?: object,
): Promise<T> {
  const response = await admin.graphql(query, variables ? { variables } : undefined);
  const json = (await response.json()) as {
    data?: T;
    errors?: Array<{ message: string }>;
  };

  if (json.errors?.length) {
    throw new GraphqlRequestError(
      json.errors.map((error) => error.message).join("; "),
      json.errors,
    );
  }

  if (!json.data) {
    throw new GraphqlRequestError("Shopify GraphQL response contained no data");
  }

  return json.data;
}

export async function paginateNodes<T>(
  fetchPage: (
    after: string | null,
  ) => Promise<{
    nodes: T[];
    pageInfo: { hasNextPage: boolean; endCursor?: string | null };
  }>,
): Promise<T[]> {
  const nodes: T[] = [];
  let after: string | null = null;
  let hasNextPage = true;

  while (hasNextPage) {
    const page = await fetchPage(after);
    nodes.push(...page.nodes);
    hasNextPage = Boolean(page.pageInfo.hasNextPage);
    after = page.pageInfo.endCursor ?? null;
    if (hasNextPage && !after) break;
  }

  return nodes;
}

export function userErrorsMessage(
  errors: Array<{ message?: string | null }> | null | undefined,
): string | null {
  if (!errors?.length) return null;
  return errors.map((error) => error.message || "Unknown error").join("; ");
}

export async function pollJob(
  admin: GraphqlClient,
  jobId: string,
  query: string,
  timeoutMs = 30000,
): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const data = await adminGraphql<{ job: { id: string; done: boolean } | null }>(
      admin,
      query,
      { id: jobId },
    );
    if (data.job?.done) return;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new GraphqlRequestError(`Timed out waiting for Shopify job ${jobId}`);
}

import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { assertCronRequest, runDailyCron } from "../services/cron.server";

async function run(request: Request) {
  try {
    assertCronRequest(request);
  } catch (error) {
    if (error instanceof Response) return error;
    throw error;
  }
  const results = await runDailyCron();
  return Response.json({ ok: true, results });
}

export const loader = async ({ request }: LoaderFunctionArgs) => run(request);
export const action = async ({ request }: ActionFunctionArgs) => run(request);

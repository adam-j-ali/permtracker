import { testWebhook } from "@/lib/api/webhooksApi";

export const dynamic = "force-dynamic";

/** One test event to the endpoint, now. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return testWebhook(request, (await context.params).id);
}

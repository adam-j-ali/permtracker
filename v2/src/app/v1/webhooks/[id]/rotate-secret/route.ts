import { rotateWebhookSecret } from "@/lib/api/webhooksApi";

export const dynamic = "force-dynamic";

/** A new signing secret for the endpoint, shown once. The old one signs beside it for 24 hours. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return rotateWebhookSecret(request, (await context.params).id);
}

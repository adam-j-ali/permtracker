import { listDeliveries } from "@/lib/api/webhooksApi";

export const dynamic = "force-dynamic";

/** One endpoint's deliveries over the last 30 days, newest first. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return listDeliveries(request, (await context.params).id);
}

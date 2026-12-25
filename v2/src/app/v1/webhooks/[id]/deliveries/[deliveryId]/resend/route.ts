import { resendDelivery } from "@/lib/api/webhooksApi";

export const dynamic = "force-dynamic";

/** One delivery's event to its endpoint again, as a new delivery. */
export async function POST(request: Request, context: { params: Promise<{ id: string; deliveryId: string }> }): Promise<Response> {
  const { id, deliveryId } = await context.params;
  return resendDelivery(request, id, deliveryId);
}

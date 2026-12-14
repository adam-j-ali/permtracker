import { serverCardResponse } from "@/lib/api/serverCard";

export const dynamic = "force-static";

export function GET(): Response {
  return serverCardResponse();
}

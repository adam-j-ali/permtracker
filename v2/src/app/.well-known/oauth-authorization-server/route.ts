import { AUTHORIZATION_SERVER, discovery } from "@/lib/connector/metadata";

export const dynamic = "force-dynamic";

export function GET(): Promise<Response> {
  return discovery(AUTHORIZATION_SERVER);
}

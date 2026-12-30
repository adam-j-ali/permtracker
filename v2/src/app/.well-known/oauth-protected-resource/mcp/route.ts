import { PROTECTED_RESOURCE, discovery } from "@/lib/connector/metadata";

export const dynamic = "force-dynamic";

export function GET(): Promise<Response> {
  return discovery(PROTECTED_RESOURCE);
}

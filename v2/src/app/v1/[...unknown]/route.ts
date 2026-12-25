import { unknownEndpoint } from "@/lib/api/route";

export const dynamic = "force-dynamic";

/**
 * Any /v1 address that isn't an endpoint. Answered as JSON like every other refusal, never with the site's HTML
 * "page not found", which a program calling an API can't read. No key is checked and nothing is counted.
 */
export { unknownEndpoint as GET, unknownEndpoint as POST, unknownEndpoint as PUT, unknownEndpoint as PATCH, unknownEndpoint as DELETE };

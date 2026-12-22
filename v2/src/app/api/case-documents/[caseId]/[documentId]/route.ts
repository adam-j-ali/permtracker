import { convexAuthNextjsToken } from "@convex-dev/auth/nextjs/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/case-documents/<case>/<document>
 *
 * A file on a person's own case, for its preview, its frame, its download and the audit file. The bytes come from
 * Convex with the person's own session (documents.serveCaseFile, which checks the case's owner), so file storage's
 * address, which needs no sign-in, never reaches a browser. Signed out answers 401; another account's file, a deleted
 * case's and one that isn't there all answer the same 404. Kept by no cache: `private, no-store`.
 */
const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
const PASSED_ON = ["content-type", "content-disposition", "content-length"];

const say = (status: number, message: string) =>
  new Response(message, { status, headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ caseId: string; documentId: string }> },
): Promise<Response> {
  let token: string | undefined;
  try {
    token = await convexAuthNextjsToken();
  } catch (error) {
    console.warn("[case-documents] couldn't read the session:", String(error));
  }
  if (!token) return say(401, "Sign in to open this file.");

  const site = process.env.NEXT_PUBLIC_CONVEX_URL?.replace(".convex.cloud", ".convex.site");
  if (!site) return say(503, "The file couldn't be read just now. Try again in a minute.");
  const { caseId, documentId } = await params;
  let file: Response;
  try {
    file = await fetch(`${site}/case-file?${new URLSearchParams({ case: caseId, document: documentId })}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
  } catch (error) {
    console.warn("[case-documents] couldn't reach the file:", String(error));
    return say(502, "The file couldn't be read just now. Try again in a minute.");
  }
  if (file.status === 401) return say(401, "Sign in to open this file.");
  if (file.status === 404) return say(404, "That file isn't on your cases.");
  if (!file.ok) return say(502, "The file couldn't be read just now. Try again in a minute.");

  const headers = new Headers(HEADERS);
  for (const name of PASSED_ON) {
    const value = file.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(file.body, { status: 200, headers });
}

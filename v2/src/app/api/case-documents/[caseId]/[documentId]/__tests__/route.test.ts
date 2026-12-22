import { beforeEach, describe, expect, it, vi } from "vitest";

const token = vi.fn();
vi.mock("@convex-dev/auth/nextjs/server", () => ({ convexAuthNextjsToken: () => token() }));

import { GET } from "../route";

const ask = () =>
  GET(new Request("https://permtracker.app/api/case-documents/c1/doc-1"), {
    params: Promise.resolve({ caseId: "c1", documentId: "doc-1" }),
  });

describe("GET /api/case-documents/<case>/<document>", () => {
  const upstream = vi.fn();
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    vi.stubGlobal("fetch", upstream);
    upstream.mockReset();
    token.mockReset();
  });

  it("signed out, asks nobody for the file", async () => {
    token.mockResolvedValue(undefined);
    const r = await ask();
    expect(r.status).toBe(401);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("passes the file on with the person's own session, private and never stored", async () => {
    token.mockResolvedValue("session");
    upstream.mockResolvedValue(new Response("%PDF", { headers: { "content-type": "application/pdf", "cache-control": "public" } }));
    const r = await ask();
    expect(upstream).toHaveBeenCalledWith("https://example.convex.site/case-file?case=c1&document=doc-1", {
      headers: { Authorization: "Bearer session" },
      cache: "no-store",
    });
    expect([r.status, r.headers.get("cache-control"), r.headers.get("content-type"), await r.text()]).toEqual([
      200, "private, no-store", "application/pdf", "%PDF",
    ]);
  });

  it("a file that isn't theirs is a 404, and a failure is never shown as the file", async () => {
    token.mockResolvedValue("session");
    upstream.mockResolvedValueOnce(new Response("x", { status: 404 }));
    expect((await ask()).status).toBe(404);
    upstream.mockResolvedValueOnce(new Response("<html>", { status: 500 }));
    const r = await ask();
    expect([r.status, await r.text()]).toEqual([502, "The file couldn't be read just now. Try again in a minute."]);
  });
});

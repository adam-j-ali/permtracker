import { describe, expect, it } from "vitest";

import { OLDER_PAGE_SENTENCE } from "@/lib/lists/serveList";

const { GET } = await import("../route");

/** The earlier case search is retired: a tab opened before Dec 2026 still asks it and is told to reload. */
describe("GET /api/case-search", () => {
  it("answers 410 with the reload sentence, never cached", async () => {
    const res = await GET();
    expect(res.status).toBe(410);
    expect(await res.json()).toEqual({ error: OLDER_PAGE_SENTENCE });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
  });
});

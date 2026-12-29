import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => revalidatePath(...a) }));

import { POST } from "../route";

const req = (body: unknown, secret = "s") =>
  new Request("https://permtracker.app/api/revalidate-form-pages", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-revalidate-secret": secret },
    body: JSON.stringify(body),
  });

describe("POST /api/revalidate-form-pages", () => {
  beforeEach(() => {
    revalidatePath.mockReset();
    vi.stubEnv("REVALIDATE_SECRET", "s");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("refuses a caller without the secret", async () => {
    expect((await POST(req({ forms: ["N-400"] }, "wrong"))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refreshes each named form's own page and the edition dates page, and names one with no page here", async () => {
    const res = await POST(req({ forms: ["N-400", "I-131", "G-1055", "../x"] }));
    const pages = ["/uscis-processing-times/n-400", "/uscis-processing-times/i-131", "/uscis-form-editions"];
    expect(await res.json()).toMatchObject({ paths: pages, unknown: ["G-1055", "../x"] });
    expect(revalidatePath.mock.calls.map((c) => c[0])).toEqual(pages);
  });

  it.each([[{}], [{ forms: [] }], [{ forms: [1] }], [{ forms: "N-400" }], [null]])("refuses %j", async (body) => {
    expect((await POST(req(body))).status).toBe(400);
  });
});

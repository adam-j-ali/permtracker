import { beforeEach, describe, expect, it, vi } from "vitest";

/** The pages a status change appears on, expired by the filing day, the change day and the employer of each move. */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath }));

const { POST } = await import("../route");
const SECRET = "test-secret-value";

const post = (body: unknown, secret: string | null = SECRET) =>
  new Request("https://permtracker.app/api/revalidate-changes", {
    method: "POST",
    headers: { "content-type": "application/json", ...(secret === null ? {} : { "x-revalidate-secret": secret }) },
    body: JSON.stringify(body),
  });

beforeEach(() => {
  revalidatePath.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
  vi.useFakeTimers({ now: new Date("2026-12-21T22:00:00Z") });
  return () => vi.useRealTimers();
});

describe("POST /api/revalidate-changes", () => {
  it("refuses a stranger, and expires nothing", async () => {
    expect((await POST(post({ filed: ["2025-08-14"] }, null))).status).toBe(403);
    expect((await POST(post({ filed: ["2025-08-14"] }, "wrong"))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("expires a move's filing day, its month and card, the day it was seen, and its employer, and names each path", async () => {
    const res = await POST(post({ filed: ["2025-08-14", "2025-08-14"], changed: ["2026-12-21"], employers: ["acme-inc"] }));
    const { paths, skipped } = (await res.json()) as { paths: string[]; skipped: number };
    expect(paths).toEqual(["/perm-queue/2025-08", "/perm-queue/2025-08/share.png", "/perm-queue/2025-08/14", "/perm-updates/2026-12-21", "/perm-employers/acme-inc"]);
    expect(skipped).toBe(0);
    expect(revalidatePath.mock.calls.map((c) => c)).toEqual(paths.map((p) => [p]));
  });

  it("skips a day no page serves and a slug that could leave its segment", async () => {
    const res = await POST(post({ filed: ["2025-02-31", "2027-01-04", "x"], changed: ["2026-12-22"], employers: ["../..", "[slug]"] }));
    expect(await res.json()).toMatchObject({ paths: [], skipped: 6 });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a malformed body and a call past its limits", async () => {
    expect((await POST(post({ filed: "2025-08-14" }))).status).toBe(400);
    expect((await POST(post({ employers: Array.from({ length: 801 }, (_, i) => `e-${i}`) }))).status).toBe(429);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

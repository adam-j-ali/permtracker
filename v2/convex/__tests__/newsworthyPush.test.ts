import { afterEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";

/** The ntfy calls made while `run` runs, answered with `status`. */
async function pushesDuring(run: () => Promise<unknown>, status = 200): Promise<{ title: string; body: string }[]> {
  const real = global.fetch;
  const pushes: { title: string; body: string }[] = [];
  global.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).startsWith("https://ntfy.sh/")) {
      pushes.push({ title: String((init?.headers as Record<string, string>)?.Title ?? ""), body: String(init?.body ?? "") });
      return new Response("{}", { status });
    }
    return real(url, init);
  }) as typeof fetch;
  try {
    await run();
  } finally {
    global.fetch = real;
  }
  return pushes;
}

const DAY = "2026-12-14";
const A = "DOL's queue moved to May 2025 on Dec 14, 2026. Source: DOL's processing times page.";
const B = "Acme Corp: 45 PERM cases certified on Dec 14, 2026. Source: DOL's case status service.";

describe("the daytime newsworthy push", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("pushes each item once a day: a later run pushes only what's new, and a grown count isn't new", async () => {
    vi.stubEnv("NTFY_TOPIC", "test_topic_123456");
    const t = createTestContext();
    const first = await pushesDuring(() => t.action(internal.newsworthy.push, { news: { day: DAY, items: [A] } }));
    expect(first).toHaveLength(1);
    expect(first[0]!.title).toBe("Newsworthy: 1 new");
    const second = await pushesDuring(() =>
      t.action(internal.newsworthy.push, { news: { day: DAY, items: [A, B.replace("45", "50")] } }),
    );
    expect(second).toHaveLength(1);
    expect(second[0]!.body).toContain("Acme Corp");
    expect(second[0]!.body).not.toContain("DOL's queue");
    const third = await pushesDuring(() => t.action(internal.newsworthy.push, { news: { day: DAY, items: [A, B] } }));
    expect(third, "nothing new: no push").toHaveLength(0);
  });

  it("records nothing when ntfy refuses, so the next run tries again", async () => {
    vi.stubEnv("NTFY_TOPIC", "test_topic_123456");
    const t = createTestContext();
    const refused = await pushesDuring(() => t.action(internal.newsworthy.push, { news: { day: DAY, items: [A] } }), 503);
    expect(refused).toHaveLength(1);
    const again = await pushesDuring(() => t.action(internal.newsworthy.push, { news: { day: DAY, items: [A] } }));
    expect(again).toHaveLength(1);
  });

  it("answers only whether it pushed (the GitHub log that prints it is public)", async () => {
    vi.stubEnv("NTFY_TOPIC", "test_topic_123456");
    const t = createTestContext();
    let out: unknown;
    await pushesDuring(async () => {
      out = await t.action(internal.newsworthy.push, { news: { day: DAY, items: [A] } });
    });
    expect(out).toEqual({ pushed: true });
    expect(await t.action(internal.newsworthy.push, { news: { day: DAY, items: [] } })).toEqual({ pushed: false });
  });
});

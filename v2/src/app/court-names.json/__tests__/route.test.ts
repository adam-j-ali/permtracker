import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/eoirCourts", () => ({ getEoirCourts: vi.fn() }));
vi.mock("@/lib/db/eoirJudges", () => ({ getEoirJudges: vi.fn() }));

import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getEoirJudges } from "@/lib/db/eoirJudges";

import * as route from "../route";

/** /court-names.json: every immigration court and judge with a page, for the site's search boxes. */
const court = (code: string, name: string, pending: number) => ({ code, name, pending, completed_by_fy: {} });
const judge = (code: string, name: string | null, decisions: number) => ({ code, name, decisions });

beforeEach(() => {
  vi.mocked(getEoirCourts).mockResolvedValue({ fy: 2026, courts: [court("ATL", "ATLANTA, GEORGIA", 50), court("MIA", "MIAMI, FLORIDA", 900)] } as never);
  vi.mocked(getEoirJudges).mockResolvedValue({ judges: [judge("AAA", "DIAO, ANNA", 40), judge("VIS", "VISITING JUDGE 1", 9), judge("BBB", null, 5)] } as never);
});

describe("/court-names.json", () => {
  it("lists the courts and the judges with a page, the busiest first, and none of the entries that name nobody", async () => {
    const res = await route.GET();
    expect(res.headers.get("X-Robots-Tag")).toBe("noindex");
    expect(await res.json()).toEqual([
      ["c", "miami-florida", "Miami, Florida", 900],
      ["c", "atlanta-georgia", "Atlanta, Georgia", 50],
      ["j", "anna-diao", "Anna Diao", 40],
    ]);
  });

  it("answers 503 when either list can't be read, never a short one", async () => {
    vi.mocked(getEoirJudges).mockResolvedValue(null);
    expect((await route.GET()).status).toBe(503);
    vi.mocked(getEoirCourts).mockRejectedValue(new Error("down"));
    expect((await route.GET()).status).toBe(503);
  });
});

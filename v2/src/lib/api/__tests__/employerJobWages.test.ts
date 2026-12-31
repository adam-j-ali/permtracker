/**
 * /wages/lca by employer: a withheld employer asked by its slug or a spelling's gets exactly what an unknown slug gets,
 * with nothing read. The entry is made up.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.WITHHELD_EMPLOYERS = "jane-q-example|Jane Q Example|Employer||1|jane-q-example-llc|";
});
const read = vi.hoisted(() => ({ employerJob: vi.fn(async () => null), pageForSpelling: vi.fn(async (): Promise<{ page: string; kind: string } | null> => null) }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/employerJobs", async (original) => ({ ...(await original<object>()), employerJob: read.employerJob }));
vi.mock("@/lib/db/employerSlugs", () => ({ pageForSpelling: read.pageForSpelling }));
vi.mock("@/lib/db/publicData", () => ({ getFreshness: async () => ({}) }));

const { readLcaWages } = await import("../figureReads");

beforeEach(() => {
  vi.clearAllMocks();
  read.pageForSpelling.mockReset().mockResolvedValue(null);
});

describe("a withheld employer's pay by job", () => {
  it("answers as an unknown employer does, before any read", async () => {
    const unknown = await readLcaWages({ soc: "15-1252", employer: "nobody-at-all" });
    vi.clearAllMocks();
    for (const employer of ["jane-q-example", "jane-q-example-llc"]) {
      expect(await readLcaWages({ soc: "15-1252", employer })).toEqual(unknown);
    }
    expect(read.employerJob).not.toHaveBeenCalled();
    expect(read.pageForSpelling).not.toHaveBeenCalled();
  });

  it("answers the same for a spelling the map leads to its page", async () => {
    const unknown = await readLcaWages({ soc: "15-1252", employer: "nobody-at-all" });
    vi.clearAllMocks();
    read.pageForSpelling.mockResolvedValueOnce({ page: "jane-q-example", kind: "employer" });
    expect(await readLcaWages({ soc: "15-1252", employer: "jane-example-of-reno" })).toEqual(unknown);
    expect(read.employerJob).not.toHaveBeenCalled();
  });
});

/**
 * /wages/lca by employer: a withheld employer asked by its slug or a spelling's gets exactly what an unknown slug gets,
 * with nothing read. The entry is made up.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.WITHHELD_EMPLOYERS = "jane-q-example|Jane Q Example|Employer||1|jane-q-example-llc|";
});
const read = vi.hoisted(() => ({ employerJob: vi.fn(async () => null), pageForSpelling: vi.fn(async () => null) }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/employerJobs", () => ({ employerJob: read.employerJob, RECENT: 0 }));
vi.mock("@/lib/db/employerSlugs", () => ({ pageForSpelling: read.pageForSpelling }));
vi.mock("@/lib/db/publicData", () => ({ getFreshness: async () => ({}) }));

const { readLcaWages } = await import("../figureReads");

beforeEach(() => vi.clearAllMocks());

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
});

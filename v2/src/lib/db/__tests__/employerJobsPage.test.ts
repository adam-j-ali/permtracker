/** The salary lookup's read: a withheld employer, or a spelling of one, reads as one nobody holds, before any read. */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.WITHHELD_EMPLOYERS = "jane-q-example|Jane Q Example|Employer||1|jane-q-example-llc|";
});
const read = vi.hoisted(() => ({ getEntityBySlug: vi.fn(async () => ({ name: "Some Employer" })), rows: vi.fn(async () => []), pageForSpelling: vi.fn(async (): Promise<{ page: string; kind: string } | null> => null) }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/publicData", () => ({ getEntityBySlug: read.getEntityBySlug }));
vi.mock("@/lib/db/client", () => ({ rows: read.rows }));
vi.mock("@/lib/db/employerSlugs", () => ({ pageForSpelling: read.pageForSpelling }));
vi.mock("@/lib/db/tableColumns", () => ({ tableColumns: async () => new Set(["p50"]) }));

const { salaryPick } = await import("../employerJobs");

beforeEach(() => {
  vi.clearAllMocks();
});

describe("a withheld employer in the salary lookup", () => {
  it("reads nothing of it, by its slug or a spelling's", async () => {
    for (const employer of ["jane-q-example", "jane-q-example-llc"]) {
      expect(await salaryPick(employer, "15-1252", 0)).toEqual({ slug: null, name: null, jobs: [], pair: null });
    }
    expect(read.pageForSpelling).not.toHaveBeenCalled();
    expect(read.rows).not.toHaveBeenCalled();
    expect(read.getEntityBySlug).not.toHaveBeenCalled();
  });

  it("reads nothing where a spelling leads to its page", async () => {
    read.pageForSpelling.mockResolvedValueOnce({ page: "jane-q-example", kind: "employer" });
    expect(await salaryPick("jane-example-of-reno", null, 0)).toEqual({ slug: null, name: null, jobs: [], pair: null });
    expect(read.rows).not.toHaveBeenCalled();
  });
});

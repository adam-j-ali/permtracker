import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The employer social card resolves in the same order as the page: the
 * published record, then the live-only record, then the record of an employer with no PERM case
 * (an employer whose only filings are H-2A, H-2B or CW-1), and a 404 only when
 * all three miss.
 *
 * It used to stop at the published record. A file-based image is attached to
 * every page in the segment, so all ~22,600 live-only employer pages advertised
 * an og:image that answered 404 to every link-preview agent (measured on
 * /perm-employers/the-wine-group-llc, 2026-09-23). The card generator is
 * mocked: this pins the ROUTING, which is where the defect was, and that each
 * record hands the card its name and nothing else (a card carries no figure).
 */

const published = { name: "Acme Corp", total: 12 };
const live = { slug: "okemos-software-llc", name: "Okemos Software LLC", cases: 1, pending: 1 };

const otherOnly = { slug: "shore-crabs", name: "Shore Crabs LLC", cases: 5, perm: 0, lca: 2, pwd: 0, h2a: 0, h2b: 3, cw1: 0 };

async function load({ found, record, other = null }: { found: unknown; record: unknown; other?: unknown }) {
  vi.resetModules();
  const generateEntityOG = vi.fn(() => "card");
  vi.doMock("@/lib/db/entityDetail", () => ({ resolveEntity: vi.fn().mockResolvedValue(found) }));
  vi.doMock("@/lib/db/liveEmployers", () => ({ liveEmployerRecord: vi.fn().mockResolvedValue(record) }));
  vi.doMock("@/lib/db/otherEmployers", () => ({ otherEmployerRecord: vi.fn().mockResolvedValue(other) }));
  vi.doMock("@/lib/entityOg", () => ({
    ENTITY_OG_SIZE: { width: 1200, height: 630 },
    generateEntityOG,
  }));
  const mod = await import("../(site)/(public)/perm-employers/[slug]/opengraph-image");
  const out = await mod.default({ params: Promise.resolve({ slug: "x" }) });
  return { out, generateEntityOG };
}

afterEach(() => {
  vi.doUnmock("@/lib/db/entityDetail");
  vi.doUnmock("@/lib/db/liveEmployers");
  vi.doUnmock("@/lib/db/otherEmployers");
  vi.doUnmock("@/lib/entityOg");
});

describe("employer social card", () => {
  it("a published employer gets its card, by the published record's name", async () => {
    const r = await load({ found: { row: published }, record: live });
    expect(r.out).toBe("card");
    expect(r.generateEntityOG).toHaveBeenCalledTimes(1);
    expect(r.generateEntityOG).toHaveBeenCalledWith("employer", "Acme Corp");
  });

  it("a live-only employer gets its card with its own name and no count, not a 404", async () => {
    const r = await load({ found: null, record: live });
    expect(r.out).toBe("card");
    expect(r.generateEntityOG).toHaveBeenCalledWith("employer", "Okemos Software LLC");
  });

  it("an employer with no PERM record gets its card, with its name and no count", async () => {
    const r = await load({ found: null, record: null, other: otherOnly });
    expect(r.out).toBe("card");
    expect(r.generateEntityOG).toHaveBeenCalledWith("employer", "Shore Crabs LLC");
  });

  it("a slug in none of the three is still a 404, like its page", async () => {
    const r = await load({ found: null, record: null });
    expect(r.out).toBeInstanceOf(Response);
    expect((r.out as Response).status).toBe(404);
  });
});

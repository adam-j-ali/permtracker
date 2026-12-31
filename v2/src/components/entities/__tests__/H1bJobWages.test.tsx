/**
 * The two lists of what employers offered by job never print or link a withheld employer. The entry is made up.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.WITHHELD_EMPLOYERS = "jane-q-example|Jane Q Example|Employer||1||";
});
vi.mock("server-only", () => ({}));
vi.mock("@/components/ui/list-pages", () => ({ ListPages: () => null }));
vi.mock("@/components/ui/intent-link", () => ({
  IntentLink: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));
vi.mock("@/lib/db/tableColumns", () => ({ tableColumns: async () => new Set(["p50"]) }));
vi.mock("@/lib/db/client", async () => {
  const { maskRowsIndexed, prepareStatement } = await import("@/lib/privacy/withheld");
  const held = { slug: "jane-q-example", name: "Jane Q Example", soc: "15-1252", title: "Software Developers", fy_from: 2024, fy_to: 2026, n: 9, p25: 100000, p50: 120000, p75: 140000 };
  return {
    rows: async (sql: string, args: unknown[]) => {
      const p = prepareStatement(sql, args);
      return maskRowsIndexed([{ ...held }], p.ctx).rows;
    },
  };
});

const { EmployerJobWages, JobEmployerWages } = await import("../H1bJobWages");

const NAMED = /jane[ -]q[ -]example/i;

describe("H-1B pay by job", () => {
  it("lists a job's employers without naming or linking a withheld one", async () => {
    const html = renderToStaticMarkup(await JobEmployerWages({ soc: "15-1252", job: "Software Developers" }));
    expect(html).toContain("Employer 1");
    expect(html).not.toMatch(NAMED);
  });

  it("lists nothing under a withheld employer's real slug, and only the label on its neutral page", async () => {
    expect(await EmployerJobWages({ slug: "jane-q-example", name: "Jane Q Example" })).toBeNull();
    const html = renderToStaticMarkup(await EmployerJobWages({ slug: "employer-1", name: "Employer 1" }));
    expect(html).toContain("employer=employer-1");
    expect(html).not.toMatch(NAMED);
  });
});

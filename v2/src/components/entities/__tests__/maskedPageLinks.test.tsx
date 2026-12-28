import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// Every link on an employer page is accounted for, so a new one can't reach a masked page unnoticed.
const SRC = path.resolve(__dirname, "../../..");

function resolve(spec: string, from: string): string | null {
  const base = spec.startsWith("@/") ? path.join(SRC, spec.slice(2)) : spec.startsWith(".") ? path.resolve(path.dirname(from), spec) : null;
  if (!base) return null;
  return ["", ".tsx", ".ts", "/index.tsx", "/index.ts"].map((e) => base + e).find((p) => existsSync(p) && statSync(p).isFile()) ?? null;
}

function employerPageFiles(): string[] {
  const seen = new Set<string>();
  const todo = [path.join(SRC, "app/(site)/(public)/perm-employers/[slug]/page.tsx")];
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const m of readFileSync(file, "utf8").matchAll(/(?:from\s+|import\()"([^"]+)"/g)) {
      const found = resolve(m[1]!, file);
      if (found) todo.push(found);
    }
  }
  return [...seen].filter((f) => f.endsWith(".tsx"));
}

/** The href of every plain link (`<a>`, `<NewTabLink>`) that isn't written as an address on this site. */
function outsideHrefs(source: string): string[] {
  const out: string[] = [];
  for (const tag of source.matchAll(/<(?:a|NewTabLink)\s/g)) {
    const at = source.indexOf("href=", tag.index);
    if (at < 0) continue;
    const i = at + 5;
    let end = i;
    if (source[i] === "{") {
      for (let depth = 0; end < source.length; end++) {
        if (source[end] === "{") depth++;
        if (source[end] === "}" && --depth === 0) break;
      }
    } else end = source.indexOf('"', i + 1);
    const value = source.slice(i, end + 1);
    if (!/^(?:"[/#]|\{`[/#])/.test(value)) out.push(value);
  }
  // The router's links are inside the site unless the address is written out.
  for (const tag of source.matchAll(/<(?:Link|PendingLink|IntentLink)\s[^>]*?href=(?:\{`|")(https?:[^"`]*)/g)) out.push(tag[1]!);
  return out;
}

const links = () =>
  employerPageFiles()
    .flatMap((f) => outsideHrefs(readFileSync(f, "utf8")).map((h) => `${path.relative(SRC, f)} ${h}`))
    .sort();


// Why each one names nobody on a masked page. A new link fails below until it's added here with its reason.
const INSIDE = "an address on this site, built from a masked name";
const PLACE = "a dataset, rule or search page that names no employer";
const HIDDEN = "not drawn on a masked page (rendered below)";
const ALLOWED: [string, string, string][] = [
  ["components/badges/BadgeCatalogue.tsx", '"${page}"', "code to copy, not a link"],
  ["components/content/ShareButtons.tsx", "{linkedinUrl}", "carries this page's own title and address, the masked ones"],
  ["components/content/ShareButtons.tsx", "{telegramUrl}", "carries this page's own title and address, the masked ones"],
  ["components/content/ShareButtons.tsx", "{twitterUrl}", "carries this page's own title and address, the masked ones"],
  ["components/content/ShareButtons.tsx", "{whatsappUrl}", "carries this page's own title and address, the masked ones"],
  ["components/data/BarRows.tsx", "\"https://www.uscis.gov/tools/reports-and-studies/immigration-and-citizenship-data\"", PLACE],
  ["components/data/ChartTips.tsx", "{shown.href}", INSIDE],
  ["components/data/DataProvenance.tsx", "{download.href}", INSIDE],
  ["components/data/DataProvenance.tsx", "{source}", PLACE],
  ["components/data/OnetMark.tsx", "\"https://www.onetcenter.org/database.html\"", PLACE],
  ["components/entities/CareersLinkLine.tsx", "{url}", HIDDEN],
  ["components/entities/EmployerAnswers.tsx", "{link.href}", INSIDE],
  ["components/entities/EnforcementNotice.tsx", "{a.sources[0].url}", "drawn for a listed real slug only, which a neutral page never has"],
  ["components/entities/FederalExclusions.tsx", "{SAM_SEARCH}", PLACE],
  ["components/entities/FilingMakeup.tsx", "{mapHref}", INSIDE],
  ["components/entities/FromDolLive.tsx", "{DOL_CASE_STATUS_URL}", PLACE],
  ["components/entities/H1bLotteryHistory.tsx", "{SOURCE}", PLACE],
  ["components/entities/LcaProfile.tsx", "{ECFR}", PLACE],
  ["components/entities/JobOpeningList.tsx", "{o.places[0]!.url}", HIDDEN],
  ["components/entities/JobPlaceLinks.tsx", "{l.url}", HIDDEN],
  ["components/entities/PaycheckProtection.tsx", "{DATASET_URL}", PLACE],
  ["components/entities/ProfileHeader.tsx", "{t.href}", INSIDE],
  ["components/entities/ProfileHeader.tsx", "{t.href}", INSIDE],
  ["components/entities/SafetyInspections.tsx", "{DATASET_URL}", PLACE],
  ["components/entities/SafetyInspections.tsx", "{inspectionUrl(i.activityNr)}", HIDDEN],
  ["components/entities/SeasonalOpeningList.tsx", "{`https://seasonaljobs.dol.gov/jobs/${encodeURIComponent(o.caseNumber)}`}", HIDDEN],
  ["components/entities/TradeAdjustment.tsx", "{DATASET_URL}", PLACE],
  ["components/entities/UscisH1bRecord.tsx", "{USCIS_H1B_GLOSSARY}", PLACE],
  ["components/entities/UscisH1bRecord.tsx", "{USCIS_H1B_HUB}", PLACE],
  ["components/entities/UscisH2aRecord.tsx", "{USCIS_H2A_HUB}", PLACE],
  ["components/entities/WageHourCases.tsx", "{DATASET_URL}", PLACE],
  ["components/entities/WarnNotice.tsx", "{r.sourceUrl}", HIDDEN],
  ["components/press/CitedBy.tsx", "{c.href}", "the page leaves this part off a masked page"],
  ["components/queue/SourceNote.tsx", "{DOL_CASE_STATUS_URL}", PLACE],
  ["components/search/RecentSearches.tsx", "{ownHref(n.number)}", INSIDE],
  ["components/search/RecentSearches.tsx", "{s.href}", INSIDE],
  ["components/tools/EntityContext.tsx", "\"https://www.dol.gov/agencies/eta/foreign-labor/performance\"", PLACE],
  ["components/tools/TelegramAlert.tsx", "{state.url}", "the alert bot's sign-up link"],
  ["components/ui/new-tab-link.tsx", "{href}", "the part itself; its callers are listed"],
  ["components/ui/open-mailbox.tsx", "{box.href}", "the reader's own mailbox (Gmail, Outlook), from the address they typed"],
];

describe("links on an employer page", () => {
  it("are all listed with why a masked page may draw them", () => {
    expect(links()).toEqual(ALLOWED.map(([f, h]) => `${f} ${h}`).sort());
  });

  it("draws no opening, inspection record or layoff report on a masked page", async () => {
    vi.resetModules();
    vi.stubEnv("WITHHELD_EMPLOYERS", "acme-widgets|Acme Widgets Inc|Employer||4||ACME WIDGET CO");
    vi.doMock("@/lib/db/seasonalOpenings", () => ({ seasonalOpenings: async () => [{ caseNumber: "H-300-26001-000001" }] }));
    vi.doMock("@/lib/db/jobOpenings", () => ({ jobOpenings: async () => ({ total: 1, openings: [{}] }) }));
    vi.doMock("@/lib/db/careersLink", () => ({ careersLink: async () => ({ url: "https://example.com/careers", seenDay: "2026-01-01" }) }));
    try {
      const { CareersLink } = await import("../CareersLink");
      const { JobOpenings } = await import("../JobOpenings");
      const { SafetyInspections } = await import("../SafetyInspections");
      const { WarnNoticeBand } = await import("../WarnNotice");
      const { SeasonalOpenings } = await import("../SeasonalOpenings");
      const inspection = { activityNr: "999999999", openDate: "2026-01-02", city: null, state: "OH", type: null, closeDate: null, name: "Employer 4", scope: null, violations: 0, serious: 0, willful: 0, repeat: 0, penalty: 0 };
      const osha = { inspections: 1, withViolations: 0, serious: 0, willful: 0, repeat: 0, violations: 0, penalty: 0, initialPenalty: 0, open: 1, afterHarm: 0, firstOpen: "2026-01-02", lastOpen: "2026-01-02", newest: [inspection] };
      const notice = { id: "1", state: "OH", noticeDate: "2026-01-02", effectiveDate: null, company: "Employer 4", kind: null, employees: 5, county: null, industry: null, employerSlug: null, sourceUrl: "https://example.gov/notice", site: null };
      const outside = (slug: string) => {
        const { container, unmount } = render(
          <>
            <SafetyInspections slug={slug} summary={osha as never} pageName="Employer 4" />
            <WarnNoticeBand slug={slug} rows={[notice as never]} pageName="Employer 4" />
          </>,
        );
        const found = [...container.querySelectorAll<HTMLAnchorElement>('a[href^="http"]')].map((a) => a.getAttribute("href")!);
        unmount();
        return found;
      };
      const match = { where: "employer_slug = ?", args: ["x"] };
      expect(outside("other-co")).toEqual(["https://www.osha.gov/ords/imis/establishment.inspection_detail?id=999999999", "https://data.dol.gov/datasets/10334", "https://example.gov/notice"]);
      expect(outside("employer-4")).toEqual(["https://data.dol.gov/datasets/10334"]);
      expect(await SeasonalOpenings({ slug: "other-co", match, readOn: null })).not.toBeNull();
      expect(await SeasonalOpenings({ slug: "employer-4", match, readOn: null })).toBeNull();
      expect(await JobOpenings({ slug: "other-co", match })).not.toBeNull();
      expect(await JobOpenings({ slug: "employer-4", match })).toBeNull();
      expect(await CareersLink({ slug: "other-co", match })).not.toBeNull();
      expect(await CareersLink({ slug: "employer-4", match })).toBeNull();
    } finally {
      vi.doUnmock("@/lib/db/seasonalOpenings");
      vi.doUnmock("@/lib/db/jobOpenings");
      vi.doUnmock("@/lib/db/careersLink");
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
});

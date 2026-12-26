import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { OFFICE_LIST_OPENS_AT, toBoardRow, toOfficeRow, type TimelineRecord } from "@/lib/communityTimeline";
import { officeByCode } from "@/lib/uscisOffices";

import { OfficeTimelines } from "../OfficeTimelines";
import { BoardTable, h4Text } from "../TimelineBoard";

/** A row's H-4 papers in words, durations only, kept apart from the lines around them. */
const rec = (over: Partial<TimelineRecord>): TimelineRecord => ({ public: true, updatedAt: Date.UTC(2026, 10, 1), ...over });
/** The cell's text as a reader gets it: tags out, runs of space as one, the way a page collapses them. */
const text = (html: string) => {
  const box = document.createElement("div");
  box.innerHTML = html;
  return (box.textContent ?? "").replace(/\s+/g, " ");
};

describe("the H-4 line", () => {
  it("says each approved paper's days, and filed with the I-539 only for the work permit", () => {
    expect(h4Text({ extensionDays: 181, workPermitDays: 162, together: true })).toBe("H-4 extension in 181 days, H-4 work permit in 162 days, filed with the I-539");
    expect(h4Text({ extensionDays: null, workPermitDays: 1, together: false })).toBe("H-4 work permit in 1 day");
    expect(h4Text({ extensionDays: 30, workPermitDays: null, together: false })).toBe("H-4 extension in 30 days");
  });

  it("sits in a board row with a space on each side, never glued to its neighbours", () => {
    const row = toBoardRow(
      rec({
        permFiledOn: "2025-01-10",
        route: "adjustment",
        premium: true,
        applicant: "dependent",
        i140FiledOn: "2025-09-01",
        h4FiledOn: "2026-01-01",
        h4ApprovedOn: "2026-07-01",
        h4EadFiledOn: "2026-01-01",
        h4EadApprovedOn: "2026-06-12",
      }),
    );
    const out = text(renderToStaticMarkup(<BoardTable rows={[row]} />));
    expect(out).toContain("premium I-140 a dependent's case H-4 extension in 181 days, H-4 work permit in 162 days, filed with the I-539 ");
    expect(out).not.toContain("2026-06-12");
  });
});

describe("a case finishing abroad, in a board row", () => {
  it("names the visa and each step after the interview, in days from the first one", () => {
    const abroad = rec({
      category: "eb3", route: "consular", i140FiledOn: "2025-01-10", interviewOn: "2026-03-02", consularAdminProcessingOn: "2026-03-02", holdReason: "documents",
      consularDocumentsSentOn: "2026-03-20", greenCardOn: "2026-05-01", passportReturnedOn: "2026-05-06", usEntryOn: "2026-06-10",
    });
    const out = text(renderToStaticMarkup(<BoardTable rows={[toBoardRow(abroad, false, false, "2026-12-24")]} />));
    expect(out).toContain("Interview day 416, On hold under 221(g) day 416, Documents sent day 434, Visa issued day 476, Passport back day 481, Entered the US day 516");
    expect(out).not.toMatch(/Green card day|\d{4}-\d\d-\d\d/);
  });
});

describe("a denied case and an I-130's interview, on the lists", () => {
  const denied = rec({ category: "eb2-niw", route: "adjustment", i485FiledOn: "2025-01-10", i485DeniedOn: "2025-09-01", greenCardOn: "2026-02-01", fieldOffice: "HAR" });

  it("names each in days on the board, with no green card beside a denial", () => {
    const family = rec({ category: "f2a", i130FiledOn: "2025-01-10", i130InterviewOn: "2025-09-01" });
    const out = text(renderToStaticMarkup(<BoardTable rows={[denied, family].map((r) => toBoardRow(r, false, false, "2026-12-24"))} />));
    expect(out).toContain("I-485 denied day 234");
    expect(out).toContain("I-130 interview day 234");
    expect(out).not.toMatch(/Green card|No later step yet|\d{4}-\d\d-\d\d/);
  });

  it("says the denial under the filing month on an office's list", () => {
    const rows = Array.from({ length: OFFICE_LIST_OPENS_AT }, () => toOfficeRow(denied, "2026-12-24"));
    const view = { total: rows.length, shared: rows.length, opensAt: OFFICE_LIST_OPENS_AT, open: true, capped: false, rows, codes: [] };
    const out = text(renderToStaticMarkup(<OfficeTimelines office={officeByCode("HAR")!} view={view} />));
    expect(out).toContain("Jan 2025 I-485 denied, day 234");
  });
});

describe("the H-4 line on an office's list", () => {
  it("follows the row's other lines with a space between", () => {
    const records = Array.from({ length: OFFICE_LIST_OPENS_AT }, (_, i) =>
      rec({ i485FiledOn: "2025-05-01", biometricsOn: `2025-06-1${i}`, fieldOffice: "HAR", h4EadFiledOn: "2025-03-01", h4EadApprovedOn: "2025-09-01" }),
    );
    const view = {
      total: records.length,
      shared: records.length,
      opensAt: OFFICE_LIST_OPENS_AT,
      open: true,
      capped: false,
      rows: records.map((r) => toOfficeRow(r)),
      codes: [],
    };
    const out = text(renderToStaticMarkup(<OfficeTimelines office={officeByCode("HAR")!} view={view} />));
    expect(out).toContain("H-4 work permit in 184 days ");
    expect(out).not.toContain("2025-09-01");
  });
});

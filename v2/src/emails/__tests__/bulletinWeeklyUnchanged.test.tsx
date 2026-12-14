/**
 * The Tuesday digest for a subscriber with no account, byte for byte as it was before an account holder's copy moved
 * into their Monday summary (Dec 13 2026). The snapshots were written by the template before its sections became
 * shared parts and are read after, so any difference a subscriber would see shows here: a word, a figure, a link, a
 * section's order.
 *
 * The clock is pinned: the footer prints the year.
 */
import { render } from "react-email";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { BulletinWeekly } from "../BulletinWeekly";
import type { DigestData } from "@convex/lib/newsletterCompose";

const NOW = Date.parse("2026-12-15T14:00:00Z");

const full: DigestData = {
  weekOf: "2026-12-14",
  dolAsOf: "2026-12-01",
  frontierMonth: "2025-12",
  averageDays: 471,
  pendingCases: 96210,
  bulletinMonth: "2027-01",
  bulletinMoves: { advanced: 6, held: 22, retrogressed: 2, total: 30 },
  bulletinRepeat: false,
  uscisQuarter: "FY2026 Q4",
  uscisMedians: [
    { form: "I-140", label: "I-140", medianMonths: 6.3 },
    { form: "I-485", label: "I-485 (employment)", medianMonths: 8 },
  ],
  uscisRepeat: false,
  notices: [
    {
      title: "Labor Certification for the Permanent Employment of Foreign Workers in the United States",
      url: "https://www.federalregister.gov/d/2026-99999",
      publicationDate: "2026-12-10",
      type: "Proposed rule",
    },
  ],
  employerMoves: [
    { name: "Acme Corp", url: "https://permtracker.app/perm-employers/acme-corp", date: "2026-12-11", sentence: "DOL certified 40 of its cases in one day" },
  ],
  ruleMoves: [
    {
      rin: "1205-AC00",
      kind: "oira-received",
      date: "2026-12-09",
      sentence: "OIRA received the PERM modernization rule for review on December 9.",
      url: "https://www.reginfo.gov/public/do/eAgendaViewRule?RIN=1205-AC00",
    },
  ],
  prefsUrl: "https://permtracker.app/prefs?token=T",
  watchedCase: { caseNumber: "G-100-26001-000001", status: "CERTIFIED", url: "https://permtracker.app/perm-case-status?case=G-100-26001-000001" },
};

const ISSUES: Record<string, DigestData> = {
  full,
  "repeat-bulletin": { ...full, bulletinRepeat: true, uscisRepeat: true, watchedCase: null, employerMoves: [], ruleMoves: [], notices: [] },
};

describe("the Tuesday digest a subscriber without an account gets is unchanged", () => {
  beforeAll(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterAll(() => {
    vi.useRealTimers();
  });

  for (const [name, data] of Object.entries(ISSUES)) {
    it(`renders the ${name} issue exactly as before`, async () => {
      const html = await render(BulletinWeekly(data));
      await expect(html).toMatchFileSnapshot(`./__snapshots__/bulletin-weekly/${name}.html`);
    });
  }
});

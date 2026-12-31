import { describe, expect, it } from "vitest";

import { DESIGNATIONS } from "@convex/lib/tpsDesignations";
import { workPermitLine } from "@convex/lib/tps";
import type { PolicyNotice } from "@/lib/db/policyNotices";
import { newerNotices, openWindows, tpsNow, tpsRow, tpsRows } from "@/lib/tpsPage";

const byCode = (code: string) => DESIGNATIONS.find((d) => d.country === code)!;

describe("where a country's TPS stands on a day", () => {
  it("keeps a termination in force through its own day, and ended from the next", () => {
    const lebanon = byCode("LB");
    expect(tpsRow(lebanon, "2026-12-14")).toMatchObject({ state: "ending", until: "2027-02-12" });
    expect(tpsRow(lebanon, "2027-02-12").state).toBe("ending");
    expect(tpsRow(lebanon, "2027-02-13").state).toBe("ended");
  });

  it("ends Sudan's TPS on the day its notice sets, with the work permits the notice extends named until then", () => {
    const sudan = byCode("SD");
    expect(tpsRow(sudan, "2026-12-22")).toMatchObject({ state: "ending", until: "2027-02-16", window: null });
    const line = workPermitLine(sudan, "2026-12-22", (d) => d)!;
    expect(line).toContain("works through 2027-02-16");
    // The notice's own list: ten card dates, and any date on or after July 22 2026 and before October 19 2026.
    expect(line).toContain("2026-10-19; any date from 2026-07-22 up to 2026-10-19; 2025-04-19; 2024-06-30; 2022-12-31; 2021-10-04; 2021-01-04; 2020-01-02; 2019-04-02; 2018-11-02; or 2017-11-02");
    expect(workPermitLine(sudan, "2027-02-16", (d) => d)).not.toBeNull();
    expect(workPermitLine(sudan, "2027-02-17", (d) => d)).toBeNull();
    expect(workPermitLine(byCode("LB"), "2026-12-22", (d) => d)).toContain("is 2026-11-27 or 2026-05-27.");
  });

  it("gives no last day where USCIS says TPS goes on past the notice's period, or the sources disagree", () => {
    expect(tpsRow(byCode("SV"), "2026-12-14")).toMatchObject({ state: "in-force", until: null });
    expect(tpsRow(byCode("NP"), "2026-12-14")).toMatchObject({ state: "ended-undated", until: null });
  });

  it("reads each designated country's re-registration window on the day, closed once its last day has passed", () => {
    expect(tpsRow(byCode("UA"), "2025-03-18").window?.state).toBe("open");
    expect(tpsRow(byCode("UA"), "2025-03-19").window?.state).toBe("closed");
  });

  it("splits the countries into TPS now and TPS ended, each once", () => {
    const { now, ended } = tpsRows("2026-12-14");
    expect(now.map((r) => r.d.country)).toEqual(["SV", "LB", "SD", "UA"]);
    expect(now.length + ended.length).toBe(DESIGNATIONS.length);
    expect(openWindows(now)).toEqual([]);
    // The latest end first.
    expect(ended[0]!.until! >= ended[1]!.until!).toBe(true);
  });
});

describe("a newer Federal Register notice than the record's", () => {
  const notice = (more: Partial<PolicyNotice>) =>
    ({ documentNumber: "2099-00001", publicationDate: "2099-01-05", title: "Extension of the Designation of Ukraine for Temporary Protected Status", url: "https://x.test", source: "federal-register", status: "published", ...more }) as PolicyNotice;
  const codes = (...n: PolicyNotice[]) => [...newerNotices(n).keys()];

  it("is named for its country, printed or filed to be printed", () => {
    expect(codes(notice({}))).toEqual(["UA"]);
    expect(codes(notice({ source: "public-inspection", status: "public-inspection" }))).toEqual(["UA"]);
    expect(newerNotices([notice({ documentNumber: "a" }), notice({ documentNumber: "b", publicationDate: "2099-02-01" })]).get("UA")!.documentNumber).toBe("b");
  });

  it("isn't the record's own notice, an older or withdrawn one, a news post, or another program's", () => {
    const own = byCode("SD").notice;
    expect(codes(notice({ documentNumber: "2026-25758", publicationDate: own.published, title: "Termination of the Designation of Sudan for Temporary Protected Status" }))).toEqual([]);
    expect(codes(notice({ publicationDate: "2020-01-01" }), notice({ status: "withdrawn" }), notice({ source: "uscis-news" }), notice({ title: "Parole for Ukraine" }))).toEqual([]);
  });

  it("never takes South Sudan's for Sudan's", () => {
    expect(codes(notice({ title: "Designation of South Sudan for Temporary Protected Status" }))).toEqual(["SS"]);
    expect(codes(notice({ title: "Designation of Sudan for Temporary Protected Status" }))).toEqual(["SD"]);
  });
});

describe("TPS said to a question", () => {
  it("opens with a country's ended TPS, and that it no longer gives permission to work", () => {
    const said = tpsNow("My client's TPS from Haiti: can they work?", "2026-12-31")!;
    expect(said[0]).toBe("TPS for Haiti ended July 27, 2026.");
    expect(said[1]).toContain("no longer lets a person work");
  });

  it("says a termination still ahead as ending, lists every country when none is named, and leaves other questions alone", () => {
    expect(tpsNow("TPS for Lebanon", "2026-12-31")![0]).toContain("ends February 12, 2027");
    expect(tpsNow("which countries have TPS", "2026-12-31")![0]).toContain("Lebanon (until February 12, 2027)");
    expect(tpsNow("Haiti green card interview", "2026-12-31")).toBeNull();
  });
});

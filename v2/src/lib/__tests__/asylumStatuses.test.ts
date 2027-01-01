import { describe, expect, it } from "vitest";

import { receiptHeadline } from "@/lib/emailHeadlines";
import { ASYLUM_TITLES, filingRejected, USCIS_STATUS_GROUPS, whatToDo } from "@/lib/uscis/statusGroups";

const groupOf = (title: string) => USCIS_STATUS_GROUPS.find((g) => g.titles.includes(title))?.key;

describe("asylum wordings", () => {
  it.each([
    ["Next Step Is Adjudication", "waiting"],
    ["Interview Is Scheduled", "waiting"],
    ["Failure to Appear for Interview", "waiting"],
    ["Failure to Appear for Biometrics Appointment", "waiting"],
    ["Application Was Closed", "closed"],
    ["Decision Was Mailed", "decided"],
    ["Decision Was Picked Up", "decided"],
    ["Application Was Not Accepted", "rejected"],
    ["Status Is Not Available Online", "no-reading"],
  ])("%s is %s", (title, key) => expect(groupOf(title)).toBe(key));

  it("lists every asylum wording in a kind", () => {
    for (const t of ASYLUM_TITLES) expect(groupOf(t), t).toBeDefined();
  });

  it("never says which way an asylum decision went", () => {
    expect(receiptHeadline("I-589", "Decision Is Pending", "Decision Was Mailed")).toBe("USCIS decided your I-589");
    expect(whatToDo("Decision Was Mailed")).toContain("granted or denied asylum, or sent the case to immigration court");
  });

  it("calls a closed application closed, never denied", () => {
    expect(receiptHeadline("I-589", "Decision Is Pending", "Application Was Closed")).toBe("USCIS closed your I-589");
  });

  it("says a filing USCIS didn't accept was rejected", () => {
    expect(receiptHeadline("I-589", "Application Was Received", "Application Was Not Accepted")).toBe("USCIS rejected your I-589");
    expect(filingRejected("Application Was Not Accepted")).toBe(true);
  });
});

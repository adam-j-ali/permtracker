import { describe, expect, it } from "vitest";
import { deadlineDigestWords, digestItemWords } from "../deadlineDigestWords";
import { NVC_DAY_LABELS } from "../nvcDayNotice";

describe("deadlineDigestWords", () => {
  it("gives one deadline a singular verb (Oct 11 2026: '1 PERM deadline need your attention')", () => {
    expect(deadlineDigestWords(1, 0)).toEqual({
      subject: "1 deadline needs your attention",
      headline: "1 deadline needs your attention",
      preview: "1 deadline coming up",
    });
  });
  it("gives several a plural one", () => {
    expect(deadlineDigestWords(4, 0).subject).toBe("4 deadlines need your attention");
  });
  it("says a lone overdue deadline is overdue", () => {
    expect(deadlineDigestWords(1, 1).subject).toBe("1 deadline is overdue");
    expect(deadlineDigestWords(3, 3).headline).toBe("3 deadlines are overdue");
  });
  it("names the overdue part of a mixed list", () => {
    expect(deadlineDigestWords(4, 1)).toEqual({
      subject: "4 deadlines need attention, 1 overdue",
      headline: "4 deadlines need attention, 1 overdue",
      preview: "1 overdue of 4 deadlines",
    });
  });
  it("names a lone deadline with its distance, and never calls an I-94 or a work permit a PERM deadline (Dec 27 2026)", () => {
    const row = (deadlineType: string, daysUntil: number) => ({ urgency: daysUntil < 0 ? "overdue" : "later", deadlineType, daysUntil });
    expect(digestItemWords([row("I-94 expires", 28)]).subject).toBe("I-94 expires in 28 days");
    expect(digestItemWords([row("RFI response due", 1)]).subject).toBe("RFI response due tomorrow");
    expect(digestItemWords([row("RFI response due", -3)]).subject).toBe("RFI response due: 3 days overdue");
    expect(digestItemWords([row("I-140 filing deadline", 27)]).subject).toBe("I-140 filing deadline: in 27 days");
    expect(digestItemWords([row("I-94 expires", 28), row("EAD expires", 30)]).subject).toBe("2 deadlines need your attention");
  });
  it("says NVC has reached a case's day, and calls a mixed list case dates", () => {
    const nvc = { urgency: "urgent", daysUntil: 0, deadlineType: NVC_DAY_LABELS.nvc_reached_documents };
    expect(digestItemWords([nvc]).subject).toBe("The National Visa Center has reached your case's day");
    expect(digestItemWords([nvc, { urgency: "urgent", daysUntil: 0, deadlineType: NVC_DAY_LABELS.nvc_reached_case }]).headline).toBe("The National Visa Center has reached the day of 2 cases");
    expect(digestItemWords([nvc, { urgency: "urgent", daysUntil: 5, deadlineType: "RFE response due" }]).subject).toBe("2 case dates need your attention");
  });
  it("asks for a look at a visa status, and calls a mixed list case dates", () => {
    const look = { urgency: "urgent", daysUntil: 0, deadlineType: "Look at your visa status again" };
    expect(digestItemWords([look]).subject).toBe("Time to look at your visa status again");
    expect(digestItemWords([look, look]).headline).toBe("Time to look at 2 visa statuses again");
    expect(digestItemWords([look, { urgency: "urgent", daysUntil: 5, deadlineType: "RFE response due" }]).subject).toBe("2 case dates need your attention");
  });
});

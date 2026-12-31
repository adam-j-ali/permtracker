// @vitest-environment jsdom
/** The alerts page's email picture is the real template drawn from a sample; writes it to a file to take the picture again. */
import { writeFileSync } from "node:fs";

import { render } from "react-email";
import { describe, expect, it } from "vitest";

import { CaseStatusChanged } from "@/emails/CaseStatusChanged";

import { CASE_EMAIL_SAMPLE } from "../caseEmailSample";

describe("the alerts page's sample email", () => {
  it("renders the case it describes", async () => {
    const html = await render(CaseStatusChanged(CASE_EMAIL_SAMPLE));
    if (process.env.CASE_EMAIL_OUT) writeFileSync(process.env.CASE_EMAIL_OUT, html);
    expect(html).toContain(CASE_EMAIL_SAMPLE.caseNumber);
    expect(html).toContain("Example Systems");
  });
});

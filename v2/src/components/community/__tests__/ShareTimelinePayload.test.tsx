import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { I485_CENTERS, NVC_DATES } from "@/lib/communityTimeline";

import { ShareTimeline } from "../ShareTimeline";

/**
 * What the share form sends is fixed: the server's checks and the Privacy Policy's lines read these fields, so a change
 * to how the form asks must never change what it posts. Each example below is filled in and saved, and the body the
 * save posts (less its random key) is held to the snapshot. A step left blank is left out of the body.
 */

const posted: Record<string, unknown>[] = [];

beforeEach(() => {
  posted.length = 0;
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  window.localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      if (url.includes("/timeline/save")) {
        posted.push(JSON.parse(init!.body!) as Record<string, unknown>);
        return new Response(JSON.stringify({ ok: true, status: "approved", message: "Saved." }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, mine: null }), { status: 200 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const form = () => <ShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" />;
const pick = (label: string, value: string, at = 0) => fireEvent.change(screen.getAllByLabelText(label)[at]!, { target: { value } });
const date = pick;

/** The body the save posted, less the random key, which is checked for its shape alone. */
async function sent(): Promise<Record<string, unknown>> {
  for (let i = 0; i < 8; i++) {
    const next = screen.queryByRole("button", { name: "Next" });
    if (!next) break;
    fireEvent.click(next);
  }
  fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
  await waitFor(() => expect(posted).toHaveLength(1));
  const { key, ...rest } = posted[0]!;
  expect(key).toMatch(/^[0-9a-f]{64}$/);
  return rest;
}

describe("the share form posts the same body however it asks", () => {
  it("an employment timeline in the US, every box filled", async () => {
    render(form());
    await screen.findByText("Add your dates");
    pick("Category", "eb2");
    pick("Country of chargeability", "india");
    pick("Whose case this is", "principal");
    pick("PERM case number, if the case has one", "g-100-25324-425560");
    date("I-140 filed", "2024-03-01");
    fireEvent.click(screen.getByLabelText("Premium"));
    date("Premium processing requested, if it was after filing", "2024-04-02");
    date("I-140 approved", "2024-04-20");
    pick("Where the I-140 was decided", "nebraska");
    date("I-485 filed", "2024-11-01");
    pick("Service center that took in the I-485", I485_CENTERS[0]!.id);
    date("Biometrics appointment", "2024-12-05");
    date("Work permit (EAD) approved", "2025-02-10");
    date("Travel document (advance parole) approved", "2025-02-11");
    date("Supplement J (I-485J) approved", "2025-03-03");
    pick("USCIS office handling the I-485", "HAR");
    date("Case moved to a field office", "2025-04-01");
    date("Interview", "2025-06-01");
    pick("The interview", "held");
    date("Green card approved, or immigrant visa issued", "2025-06-20");
    date("Green card arrived in the mail", "2025-07-01");

    fireEvent.click(screen.getByRole("button", { name: "Add an account update", hidden: true }));
    date("Date it showed", "2024-11-04");
    pick("Form", "i485");
    pick("Code", "IAF");
    fireEvent.click(screen.getByRole("button", { name: "Add something you did", hidden: true }));
    pick("What you did", "service-request");
    date("The day", "2025-05-02");
    date("H-4 extension (I-539) filed", "2024-11-01");
    date("H-4 extension (I-539) approved", "2025-03-01");
    date("H-4 work permit (I-765, category (c)(26)) filed", "2024-11-01");
    date("H-4 work permit approved", "2025-03-02");
    pick("How the H-4 work permit was filed", "with-i539");
    pick("On which form", "i140");
    pick("What it asked about", "ability-to-pay");
    date("RFE dated", "2024-04-05");
    date("Response sent", "2024-04-15");
    pick("What happened", "approved");
    fireEvent.click(screen.getByRole("button", { name: "Add another RFE", hidden: true }));
    pick("On which form", "i485", 1);
    pick("What it asked about", "medical", 1);
    date("RFE dated", "2025-04-20", 1);

    for (let i = 0; i < 8; i++) {
      const next = screen.queryByRole("button", { name: "Next" });
      if (!next) break;
      fireEvent.click(next);
    }
    fireEvent.click(screen.getByRole("checkbox", { name: /show my timeline in the public lists/i }));
    expect(await sent()).toMatchInlineSnapshot(`
      {
        "accountEvents": [
          {
            "code": "IAF",
            "form": "i485",
            "on": "2024-11-04",
          },
        ],
        "apOn": "2025-02-11",
        "applicant": "principal",
        "biometricsOn": "2024-12-05",
        "cardArrivedOn": "2025-07-01",
        "caseNumber": "G-100-25324-425560",
        "category": "eb2",
        "contacts": [
          {
            "kind": "service-request",
            "on": "2025-05-02",
          },
        ],
        "country": "india",
        "eadOn": "2025-02-10",
        "fieldOffice": "HAR",
        "greenCardOn": "2025-06-20",
        "h4ApprovedOn": "2025-03-01",
        "h4EadApprovedOn": "2025-03-02",
        "h4EadFiledOn": "2024-11-01",
        "h4EadRoute": "with-i539",
        "h4FiledOn": "2024-11-01",
        "i140ApprovedOn": "2024-04-20",
        "i140Center": "nebraska",
        "i140FiledOn": "2024-03-01",
        "i485Center": "WSC",
        "i485FiledOn": "2024-11-01",
        "i485jApprovedOn": "2025-03-03",
        "interview": "held",
        "interviewOn": "2025-06-01",
        "moreRfes": [
          {
            "form": "i485",
            "issuedOn": "2025-04-20",
            "outcome": null,
            "reason": "medical",
            "respondedOn": null,
          },
        ],
        "officeMovedOn": "2025-04-01",
        "premium": true,
        "premiumOn": "2024-04-02",
        "public": true,
        "rfeForm": "i140",
        "rfeIssuedOn": "2024-04-05",
        "rfeOutcome": "approved",
        "rfeReason": "ability-to-pay",
        "rfeRespondedOn": "2024-04-15",
        "route": "adjustment",
      }
    `);
  });

  it("a family timeline abroad, with the National Visa Center's steps", async () => {
    render(form());
    await screen.findByText("Add your dates");
    pick("Category", "f2a");
    pick("Country of chargeability", "mexico");
    pick("Whose case this is", "dependent");
    pick("After the I-130", "consular");
    date("I-130 filed", "2023-04-01");
    date("I-130 approved", "2024-09-15");
    for (const [i, f] of NVC_DATES.entries()) date(f.label, `2024-10-0${i + 1}`);
    date("Interview", "2025-09-10");
    pick("The interview", "held");
    date("Green card approved, or immigrant visa issued", "2025-09-12");
    expect(await sent()).toMatchInlineSnapshot(`
      {
        "applicant": "dependent",
        "category": "f2a",
        "country": "mexico",
        "ds260SubmittedOn": "2024-10-04",
        "greenCardOn": "2025-09-12",
        "i130ApprovedOn": "2024-09-15",
        "i130FiledOn": "2023-04-01",
        "interview": "held",
        "interviewOn": "2025-09-10",
        "nvcDocumentarilyCompleteOn": "2024-10-05",
        "nvcFeesPaidOn": "2024-10-03",
        "nvcReceivedOn": "2024-10-01",
        "nvcWelcomeLetterOn": "2024-10-02",
        "public": false,
        "route": "consular",
      }
    `);
  });

  it("leaves out every step left blank", async () => {
    render(form());
    await screen.findByText("Add your dates");
    date("I-485 filed", "2025-05-01");
    date("Biometrics appointment", "2025-06-10");
    expect(await sent()).toMatchInlineSnapshot(`
      {
        "biometricsOn": "2025-06-10",
        "i485FiledOn": "2025-05-01",
        "public": false,
        "route": "adjustment",
      }
    `);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { I485_CENTERS, NVC_DATES } from "@/lib/communityTimeline";

/** The switch (WORK_DETAILS_OPEN), turned per test. */
const flag = vi.hoisted(() => ({ open: false }));
vi.mock("@/lib/communityTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/communityTimeline")>();
  return {
    ...real,
    get WORK_DETAILS_OPEN() {
      return flag.open;
    },
  };
});

import { ShareTimeline } from "../ShareTimeline";

/**
 * What the share form sends is fixed: the server's checks and the Privacy Policy's lines read these fields, so a change
 * to how the form asks must never change what it posts. Each example below is filled in and saved, and the body the
 * save posts (less its random key) is held to the snapshot. A step left blank is left out of the body.
 */

const posted: Record<string, unknown>[] = [];

beforeEach(() => {
  posted.length = 0;
  flag.open = false;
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
/** The form asks one question a screen: these press what's on the screen in view. */
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const next = () => tap("Next");
/** A skip under one day, on a screen that asks two. */
const skipIn = (day: string, name: string) => fireEvent.click(within(screen.getByLabelText(day).closest<HTMLElement>("[data-day]")!).getByRole("button", { name }));
/** The screen in view's question. */
const asked = () => [...document.querySelectorAll<HTMLElement>("#share [data-q]")].find((el) => !el.closest("[hidden]"))!;

/** The body the save posted, less the random key, which is checked for its shape alone. */
async function sent(): Promise<Record<string, unknown>> {
  expect(screen.getByText("Last step")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
  await waitFor(() => expect(posted).toHaveLength(1));
  const { key, ...rest } = posted[0]!;
  expect(key).toMatch(/^[0-9a-f]{64}$/);
  return rest;
}

// Each test answers every screen of the form in turn, so it gets longer than the default 10 s on a busy machine.
const WALK_MS = 30_000;

describe("the share form posts the same body however it asks", () => {
  it("an employment timeline in the US, every box filled", async () => {
    render(form());
    await screen.findByText(/^Question 1 of/);
    tap(/^A job/);
    tap(/^EB-2$/);
    tap(/^Adjusting status in the US/);
    pick("PERM case number, if the case has one", "g-100-25324-425560");
    next();
    date("I-140 filed", "2024-03-01");
    date("I-140 approved", "2024-04-20");
    pick("Where the I-140 was decided", "nebraska");
    next();
    tap("Premium");
    date("Premium processing requested, if it was after filing", "2024-04-02");
    next();
    date("I-485 filed", "2024-11-01");
    pick("Service center that took in the I-485", I485_CENTERS[0]!.id);
    date("Green card approved, or immigrant visa issued", "2025-06-20");
    date("Green card arrived in the mail", "2025-07-01");
    next();
    date("Biometrics appointment", "2024-12-05");
    next();
    date("Work permit (EAD) approved", "2025-02-10");
    date("Travel document (advance parole) approved", "2025-02-11");
    next();
    date("Supplement J (I-485J) approved", "2025-03-03");
    next();
    pick("USCIS office handling the I-485", "HAR");
    date("Case moved to a field office", "2025-04-01");
    next();
    tap("Held");
    date("Interview", "2025-06-01");
    next();
    tap("India");
    tap("The main applicant");
    expect(asked().textContent).toBe("Anything else to add?");
    tap("A request for evidence (RFE) or a notice of intent to deny");
    tap("Updates in your USCIS account");
    tap("Something you did to move the case");
    tap(/^A spouse.s/);
    next();
    pick("On which form", "i140");
    pick("What it asked about", "ability-to-pay");
    date("RFE dated", "2024-04-05");
    date("Response sent", "2024-04-15");
    pick("What happened", "approved");
    tap("Add another RFE or notice");
    pick("What USCIS sent", "noid", 1);
    pick("On which form", "i485", 1);
    pick("What it asked about", "medical", 1);
    date("Notice dated", "2025-04-20");
    next();
    tap("Add an account update");
    date("Date it showed", "2024-11-04");
    pick("Form", "i485");
    pick("Code", "IAF");
    next();
    tap("Add something you did");
    pick("What you did", "service-request");
    date("The day", "2025-05-02");
    next();
    date("H-4 extension (I-539) filed", "2024-11-01");
    date("H-4 extension (I-539) approved", "2025-03-01");
    date("H-4 work permit (I-765, category (c)(26)) filed", "2024-11-01");
    date("H-4 work permit approved", "2025-03-02");
    pick("How the H-4 work permit was filed", "with-i539");
    next();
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
        "inSearch": true,
        "interview": "held",
        "interviewOn": "2025-06-01",
        "moreRfes": [
          {
            "form": "i485",
            "issuedOn": "2025-04-20",
            "notice": "noid",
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
  }, WALK_MS);

  it("a family timeline abroad, with the National Visa Center's steps", async () => {
    render(form());
    await screen.findByText(/^Question 1 of/);
    tap(/^Family/);
    tap(/^F2A/);
    tap("Consular processing abroad");
    date("I-130 filed", "2023-04-01");
    date("I-130 approved", "2024-09-15");
    next();
    for (const [i, f] of NVC_DATES.entries()) {
      date(f.label, `2024-10-0${i + 1}`);
      next();
    }
    pick("Which post (US embassy or consulate) has the case?", "ciudad-juarez");
    next();
    tap("Held");
    date("Interview", "2025-09-10");
    date("Green card approved, or immigrant visa issued", "2025-09-12");
    next();
    // The passport and the entry, skipped.
    next();
    tap("Mexico");
    tap("A spouse or child (a dependent)");
    // Nothing else to add: the extras' screen moves on with none picked.
    next();
    expect(await sent()).toMatchInlineSnapshot(`
      {
        "applicant": "dependent",
        "category": "f2a",
        "consulate": "ciudad-juarez",
        "country": "mexico",
        "ds260SubmittedOn": "2024-10-04",
        "greenCardOn": "2025-09-12",
        "i130ApprovedOn": "2024-09-15",
        "i130FiledOn": "2023-04-01",
        "interview": "held",
        "interviewOn": "2025-09-10",
        "nvcDocumentarilyCompleteOn": "2024-10-05",
        "nvcFeesPaidOn": "2024-10-03",
        "nvcOnRow": true,
        "nvcReceivedOn": "2024-10-01",
        "nvcWelcomeLetterOn": "2024-10-02",
        "public": false,
        "route": "consular",
      }
    `);
  }, WALK_MS);

  it("marks the National Visa Center's days for the row only from the screen that says they join it", async () => {
    render(form());
    await screen.findByText(/^Question 1 of/);
    tap(/^Family/);
    tap(/^F2A/);
    tap("Consular processing abroad");
    date("I-130 filed", "2023-04-01");
    next();
    date(NVC_DATES[0]!.label, "2024-10-01");
    // Sent from a question's own screen (a browser's Enter, an autofill), where the last screen's line isn't in view.
    const box = screen.getByRole("form", { name: "Your timeline" });
    expect([...box.querySelectorAll('[data-row-says="nvc"]')].every((el) => el.closest("[hidden]"))).toBe(true);
    fireEvent.submit(box);
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ nvcReceivedOn: "2024-10-01" });
    expect(posted[0]).not.toHaveProperty("nvcOnRow");
  }, WALK_MS);

  it("an older timeline opened on its answers is told what its row will show before it's saved", async () => {
    window.localStorage.setItem("pt-timeline-key", "a".repeat(64));
    const mine = { category: "f2a", route: "consular", i130FiledOn: "2023-04-01", i130ApprovedOn: "2024-09-15", nvcReceivedOn: "2024-10-01", interview: "held", interviewOn: "2025-09-10", interviewScheduledOn: "2025-08-01", consulate: "ciudad-juarez", public: true };
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { body?: string }) => {
      if (url.includes("/timeline/save")) posted.push(JSON.parse(init!.body!) as Record<string, unknown>);
      return new Response(JSON.stringify({ ok: true, status: "approved", message: "Saved.", mine: { input: mine, status: "approved", permFiledOn: null, permCertifiedOn: null } }), { status: 200 });
    }));
    render(form());
    const button = await screen.findByRole("button", { name: "Save changes", hidden: true });
    const words = document.querySelector("#share form")!.textContent!;
    expect(words).toContain("The National Visa Center's days count in the consular figures. If your timeline is in the public lists, its row shows them too");
    expect(words).toContain("its row shows the day you were told of your interview too, as days from filing: never the dates.");
    expect(words).toContain("its row names your consulate only once at least 5 listed timelines name it.");
    fireEvent.click(button);
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({ nvcOnRow: true });
  }, WALK_MS);

  it("an NIW timeline with its three details, asked only once their switch is on", async () => {
    flag.open = true;
    render(form());
    await screen.findByText(/^Question 1 of/);
    tap(/^A job/);
    tap("EB-2 with a national interest waiver");
    tap(/^Adjusting status in the US/);
    tap("I don't have it");
    date("I-140 filed", "2025-01-10");
    date("I-140 approved", "2025-06-02");
    next();
    tap("Regular, no premium");
    skipIn("I-485 filed", "Not yet");
    tap("India");
    tap("The main applicant");
    // The field of work is a menu, its question the label.
    expect(asked()).toBe(screen.getByLabelText("Your field of work"));
    pick("Your field of work", "life-sciences");
    next();
    tap("Research (a university, hospital or lab)");
    tap("I did, without a lawyer");
    expect(asked().textContent).toBe("Anything else to add?");
    next();
    expect(await sent()).toMatchInlineSnapshot(`
      {
        "applicant": "principal",
        "category": "eb2-niw",
        "country": "india",
        "filedBy": "self",
        "i140ApprovedOn": "2025-06-02",
        "i140FiledOn": "2025-01-10",
        "premium": false,
        "premiumOn": null,
        "public": false,
        "route": "adjustment",
        "workField": "life-sciences",
        "workSector": "research",
      }
    `);
  }, WALK_MS);

  it("leaves out every step left blank", async () => {
    render(form());
    await screen.findByText(/^Question 1 of/);
    // Every question skipped but two days: each kind of skip leaves its field out.
    tap("Not sure");
    // With no road picked, the eleven categories are a menu.
    next();
    tap("Not sure yet");
    tap("I don't have it");
    skipIn("I-140 filed", "I don't know");
    skipIn("I-140 approved", "Not yet");
    next();
    date("I-485 filed", "2025-05-01");
    skipIn("Green card approved, or immigrant visa issued", "Not yet");
    date("Biometrics appointment", "2025-06-10");
    next();
    skipIn("Work permit (EAD) approved", "I don't know");
    skipIn("Travel document (advance parole) approved", "Not yet");
    tap("Not yet");
    next();
    tap("Not yet");
    tap("Not saying");
    tap("Not saying");
    next();
    expect(await sent()).toMatchInlineSnapshot(`
      {
        "biometricsOn": "2025-06-10",
        "i485FiledOn": "2025-05-01",
        "public": false,
        "route": "adjustment",
      }
    `);
  }, WALK_MS);
});

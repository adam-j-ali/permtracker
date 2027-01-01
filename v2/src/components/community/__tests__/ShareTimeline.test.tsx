import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";

import { ShareTimeline } from "../ShareTimeline";

/**
 * The form on a USCIS office's page and on the timelines page. What must hold: it needs no case number; it asks one
 * question a screen, the road first, with the office prefilled on its own screen; sharing is the person's own tick; a
 * save sends a 64-hex key it then keeps, and says the timeline waits for review; the edit code is copied or pasted and
 * never put in an address; and nothing renders when there's no backend to post to.
 */

const HAR = "HAR";
const calls: { url: string; body: Record<string, unknown> | null }[] = [];
let mineReply: unknown = null;
let copied: string[] = [];

const el = () => (
  <ShareTimeline office={HAR} sharePath="/i485-by-field-office/hartford-connecticut#timelines" shareLabel="Hartford's timelines" />
);

beforeEach(() => {
  calls.length = 0;
  copied = [];
  mineReply = null;
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  window.localStorage.clear();
  Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText: async (t: string) => void copied.push(t) } });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: { body?: string }) => {
      const body = init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : null;
      calls.push({ url, body });
      if (url.includes("/timeline/save")) {
        return new Response(JSON.stringify({ ok: true, status: "pending", message: "Your timeline is saved. It shows on the site once we've checked it, usually within a day." }), { status: 200 });
      }
      if (url.includes("/timeline/remove")) return new Response(JSON.stringify({ ok: true, message: "Your timeline was removed." }), { status: 200 });
      return new Response(JSON.stringify({ ok: true, mine: mineReply }), { status: 200 });
    }),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const saveCall = () => calls.find((c) => c.url.includes("/timeline/save"));

/** The form asks one question a screen; the board box, the consent and the save sit on its last. Walk there. */
function toLastStep(): void {
  for (let i = 0; i < 40; i++) {
    const next = screen.queryByRole("button", { name: "Next" });
    if (!next) return;
    fireEvent.click(next);
  }
}
async function lastStep(): Promise<void> {
  await screen.findByText(/^(Question 1 of|Last step)/);
  toLastStep();
  expect(screen.getByText("Last step")).toBeInTheDocument();
}
/** The questions on view: one a screen. */
/** A skip under one day, on a screen that asks two. */
const skipIn = (day: string, name: string) =>
  fireEvent.click(within(screen.getByLabelText(day).closest<HTMLElement>("[data-day]")!).getByRole("button", { name }));
const onView = () => [...document.querySelectorAll<HTMLElement>("[data-q]")].filter((el) => !el.closest("[hidden]"));
/** The answers a question offers as cards, by their words, read from the page whether or not it's on view. */
const cards = (question: RegExp) =>
  within(screen.getByRole("group", { name: question, hidden: true }))
    .getAllByRole("button", { hidden: true })
    .filter((b) => b.hasAttribute("aria-pressed"))
    .map((b) => b.textContent!.trim());


describe("ShareTimeline", () => {
  it("is opened by the page's own link to it, and by no other link", () => {
    const { container } = render(
      <>
        <a href="#share">Add your priority date</a>
        <a href="#elsewhere">Another part</a>
        {el()}
      </>,
    );
    const fold = container.querySelector("details");
    fireEvent.click(screen.getByText("Another part"));
    expect(fold?.open).toBe(false);
    fireEvent.click(screen.getByText("Add your priority date"));
    expect(fold?.open).toBe(true);
  });

  it("renders nothing when the build has no backend to post to", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "");
    const { container } = render(el());
    await waitFor(() => expect(container.innerHTML).toBe(""));
    expect(renderToStaticMarkup(el())).toBe("");
  });

  it("is drawn by the server, so it doesn't push the page down when the scripts start", () => {
    // On the timelines page it sits under the lede, above the figures.
    const html = renderToStaticMarkup(el());
    expect(html).toContain('id="share"');
    expect(html).toContain("Add your dates");
  });

  it("opens itself when the address names it, so a link to it lands on the form, not on a fold (Dec 8 2026)", async () => {
    window.history.replaceState(null, "", "/green-card-timelines#share");
    const { container } = render(el());
    await waitFor(() => expect(container.querySelector("#share details")!.hasAttribute("open")).toBe(true));
    window.history.replaceState(null, "", "/");
  });

  it("takes its own id, so a page with two forms gives each one its own", () => {
    expect(renderToStaticMarkup(<ShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" id="share-again" />)).toContain('id="share-again"');
  });

  it("asks one question a screen, the road first, with the office picked on its own screen", async () => {
    render(el());
    expect(await screen.findByText("Question 1 of 15")).toBeInTheDocument();
    expect(onView().map((q) => q.textContent)).toEqual(["What is your green card based on?"]);
    const office = screen.getByLabelText("USCIS office handling the I-485") as HTMLSelectElement;
    expect(office.value).toBe(HAR);
    expect(office.selectedOptions[0]!.textContent).toBe("Hartford, Connecticut");
    for (const name of ["I-485 filed", "Biometrics appointment", "Green card approved, or immigrant visa issued", "PERM case number, if the case has one"]) {
      expect(screen.getByLabelText(name)).toBeInTheDocument();
    }
    expect(cards(/^Country of chargeability/)).toEqual(["Rest of world", "India", "China (mainland born)", "Mexico", "Philippines"]);
    // Not sure of the road: every category, EB-1 and waiver cases too (they have no PERM case), in a menu.
    fireEvent.click(screen.getByRole("button", { name: "Not sure" }));
    expect(onView()).toEqual([screen.getByLabelText("Category")]);
    const categories = Array.from((screen.getByLabelText("Category") as HTMLSelectElement).options).map((o) => o.value);
    expect(categories).toEqual(["", "eb1", "eb2", "eb2-niw", "eb3", "eb3-other", "family-ir", "f1", "f2a", "f2b", "f3", "f4"]);
    // A job: its five categories as cards, one tap each.
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(screen.getByRole("button", { name: /^A job/ }));
    expect(cards(/^Which category/)).toEqual(["EB-1", "EB-2", "EB-2 with a national interest waiver", "EB-3 professional or skilled", "EB-3 other workers"]);
  });

  it("moves on with Enter and puts the focus on the next question", async () => {
    render(el());
    await screen.findByText("Question 1 of 15");
    fireEvent.click(screen.getByRole("button", { name: /^A job/ }));
    fireEvent.click(screen.getByRole("button", { name: /^EB-2$/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Adjusting status/ }));
    const box = screen.getByLabelText("PERM case number, if the case has one");
    expect(onView()).toEqual([box]);
    fireEvent.keyDown(box, { key: "Enter" });
    const filed = screen.getByLabelText("I-140 filed");
    expect(onView()).toEqual([filed]);
    await waitFor(() => expect(document.activeElement).toBe(filed));
    expect(screen.getByText("Question 5 of 15")).toBeInTheDocument();
  });

  it("skips what follows a step that hasn't happened yet", async () => {
    render(el());
    await screen.findByText("Question 1 of 15");
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    // The I-140's filing and its approval share a screen, the filing first and in focus.
    expect(onView()).toEqual([screen.getByLabelText("I-140 filed")]);
    expect(screen.getByLabelText("I-140 approved").closest("[hidden]")).toBeNull();
    skipIn("I-140 filed", "Not yet");
    // No I-140 yet: its approval, and everything after it, can't have happened. The office stays (it's prefilled).
    expect(onView()).toEqual([screen.getByLabelText("USCIS office handling the I-485")]);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onView().map((q) => q.textContent)).toEqual(["Country of chargeability"]);
    expect(screen.getByText("Question 7 of 9")).toBeInTheDocument();
  });

  it("refuses a decision dated before its filing, on its screen, naming both days", async () => {
    render(el());
    await screen.findByText("Question 1 of 15");
    for (let i = 0; i < 4; i++) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.change(screen.getByLabelText("I-140 filed"), { target: { value: "2025-05-01" } });
    fireEvent.change(screen.getByLabelText("I-140 approved"), { target: { value: "2025-04-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The approval day, Apr 1, 2025, is before the filing day, May 1, 2025. Check both days.");
    expect(onView()).toEqual([screen.getByLabelText("I-140 filed")]);
    fireEvent.change(screen.getByLabelText("I-140 approved"), { target: { value: "2025-06-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(onView().map((q) => q.textContent)).toEqual(["Did the I-140 have premium processing?"]);
  });

  it("opens a saved timeline on its answers, and Change puts the focus on the answer it names", async () => {
    window.localStorage.setItem("pt-timeline-key", "a".repeat(64));
    mineReply = {
      input: { fieldOffice: "BOS", i140FiledOn: "2024-03-01", i140ApprovedOn: "2024-04-20", public: false },
      caseNumber: null,
      status: "approved",
      permFiledOn: null,
      permCertifiedOn: null,
    };
    render(el());
    fireEvent.click(await screen.findByRole("button", { name: "Change I-140 approved" }));
    const approved = screen.getByLabelText("I-140 approved");
    expect(approved.closest("[hidden]")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(approved));
    // Done goes back to the answers.
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
  });

  it("leaves sharing in the lists to the person: the box starts unticked", async () => {
    render(el());
    await lastStep();
    expect(await screen.findByRole("checkbox", { name: /show my timeline in the public lists/i })).not.toBeChecked();
  });

  it("refuses to send a timeline with no date, and a case number that isn't a PERM number", async () => {
    const { unmount } = render(el());
    await lastStep();
    fireEvent.click(await screen.findByRole("button", { name: "Save my timeline" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/at least one date/i);
    unmount();
    // The number is checked on its own screen: Next stays there and says why.
    render(el());
    await screen.findByText("Question 1 of 15");
    for (let i = 0; i < 3; i++) fireEvent.click(screen.getByRole("button", { name: "Next" }));
    const box = screen.getByLabelText("PERM case number, if the case has one");
    expect(onView()).toEqual([box]);
    fireEvent.change(box, { target: { value: "12345" } });
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/isn't a PERM case number/i);
    expect(onView()).toEqual([box]);
    expect(saveCall()).toBeUndefined();
  });

  it("saves with no case number, keeps the key, and says the timeline waits for review", async () => {
    render(el());
    fireEvent.change(await screen.findByLabelText("I-485 filed"), { target: { value: "2025-05-01" } });
    fireEvent.change(screen.getByLabelText("Biometrics appointment"), { target: { value: "2025-06-10" } });
    toLastStep();
    fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
    await waitFor(() => expect(saveCall()).toBeDefined());
    const sent = saveCall()!.body!;
    expect(sent.key).toMatch(/^[0-9a-f]{64}$/);
    expect("caseNumber" in sent).toBe(false);
    // No USCIS account reading in the form: no box was asked, so no tick is sent.
    expect("readerConsentAt" in sent).toBe(false);
    expect(sent).toMatchObject({ fieldOffice: HAR, i485FiledOn: "2025-05-01", biometricsOn: "2025-06-10", public: false });
    expect(await screen.findByText(/Waiting for review/)).toBeInTheDocument();
    expect(screen.getByText(/Your timeline is saved/)).toBeInTheDocument();
    await waitFor(() => expect(window.localStorage.getItem("pt-timeline-key")).toBe(sent.key));
    // The key is never in the address.
    expect(window.location.href).not.toContain(sent.key as string);
  });

  it("with a PERM case number, sends it and keeps the key under that case too, so the case's page opens it", async () => {
    render(el());
    fireEvent.change(await screen.findByLabelText("I-485 filed"), { target: { value: "2025-05-01" } });
    fireEvent.change(screen.getByLabelText("PERM case number, if the case has one"), { target: { value: " g-100-25324-425560 " } });
    toLastStep();
    fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
    await waitFor(() => expect(saveCall()).toBeDefined());
    const sent = saveCall()!.body!;
    expect(sent.caseNumber).toBe("G-100-25324-425560");
    await waitFor(() => expect(window.localStorage.getItem("pt-timeline-key:G-100-25324-425560")).toBe(sent.key));
  });

  it("after a save, copies the list's canonical link and the edit code", async () => {
    render(el());
    fireEvent.change(await screen.findByLabelText("I-485 filed"), { target: { value: "2025-05-01" } });
    toLastStep();
    fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
    fireEvent.click(await screen.findByRole("button", { name: "Copy the link to Hartford's timelines" }));
    await waitFor(() => expect(copied).toEqual(["https://permtracker.app/i485-by-field-office/hartford-connecticut#timelines"]));
    fireEvent.click(screen.getByRole("button", { name: "Copy my edit code" }));
    await waitFor(() => expect(copied[1]).toBe(saveCall()!.body!.key));
    expect(await screen.findByRole("button", { name: "Edit code copied" })).toBeInTheDocument();
  });

  it("opens a returning browser's own timeline, with its status and its case number", async () => {
    window.localStorage.setItem("pt-timeline-key", "a".repeat(64));
    mineReply = { input: { fieldOffice: "BOS", i485FiledOn: "2025-05-01", public: true }, caseNumber: "G-100-25324-425560", status: "approved", permFiledOn: null, permCertifiedOn: null };
    render(el());
    expect(await screen.findByText("Your timeline")).toBeInTheDocument();
    expect((screen.getByLabelText("USCIS office handling the I-485") as HTMLSelectElement).value).toBe("BOS");
    expect((screen.getByLabelText("PERM case number, if the case has one") as HTMLInputElement).value).toBe("G-100-25324-425560");
    expect(screen.queryByText(/Waiting for review/)).toBeNull();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    expect(calls.find((c) => c.url.includes("/timeline/mine"))!.body).toEqual({ key: "a".repeat(64) });
  });

  it("finds a timeline this browser saved on a case's page before it had a key of its own", async () => {
    window.localStorage.setItem("pt-timeline-key:G-100-25324-425560", "b".repeat(64));
    mineReply = { input: { i140FiledOn: "2025-02-01", public: false }, caseNumber: "G-100-25324-425560", status: "approved", permFiledOn: null, permCertifiedOn: null };
    render(el());
    expect(await screen.findByText("Your timeline")).toBeInTheDocument();
    expect(calls.find((c) => c.url.includes("/timeline/mine"))!.body).toEqual({ key: "b".repeat(64) });
  });

  it("tells the author of a declined timeline what to do", async () => {
    window.localStorage.setItem("pt-timeline-key", "a".repeat(64));
    mineReply = { input: { i485FiledOn: "2025-05-01" }, caseNumber: null, status: "declined", permFiledOn: null, permCertifiedOn: null };
    render(el());
    expect(await screen.findByText(/isn't showing: its dates didn't look right/)).toBeInTheDocument();
  });

  it("opens a timeline from another device by its pasted edit code, and refuses a code that isn't one", async () => {
    render(el());
    const box = await screen.findByLabelText("Saved one on another device? Paste its edit code");
    expect(box.className).toContain("ph-no-capture");
    fireEvent.change(box, { target: { value: "not-a-code" } });
    fireEvent.click(screen.getByRole("button", { name: "Open the timeline" }));
    expect(await screen.findByText(/An edit code is 64 letters and digits/)).toBeInTheDocument();
    expect(calls.some((c) => c.url.includes("/timeline/mine"))).toBe(false);

    mineReply = { input: { fieldOffice: HAR, i485FiledOn: "2025-05-01" }, caseNumber: null, status: "pending", permFiledOn: null, permCertifiedOn: null };
    fireEvent.change(box, { target: { value: ` ${"C".repeat(64)} ` } });
    fireEvent.click(screen.getByRole("button", { name: "Open the timeline" }));
    expect(await screen.findByText("Your timeline")).toBeInTheDocument();
    expect(window.localStorage.getItem("pt-timeline-key")).toBe("c".repeat(64));
  });

  it("says so when a pasted code opens nothing, and keeps no key", async () => {
    render(el());
    fireEvent.change(await screen.findByLabelText("Saved one on another device? Paste its edit code"), { target: { value: "d".repeat(64) } });
    fireEvent.click(screen.getByRole("button", { name: "Open the timeline" }));
    expect(await screen.findByText(/That code doesn't open a timeline/)).toBeInTheDocument();
    expect(window.localStorage.getItem("pt-timeline-key")).toBeNull();
  });

  it("removes the timeline and forgets its key everywhere it was kept", async () => {
    window.localStorage.setItem("pt-timeline-key", "a".repeat(64));
    window.localStorage.setItem("pt-timeline-key:G-100-25324-425560", "a".repeat(64));
    mineReply = { input: { i485FiledOn: "2025-05-01" }, caseNumber: "G-100-25324-425560", status: "approved", permFiledOn: null, permCertifiedOn: null };
    render(el());
    fireEvent.click(await screen.findByRole("button", { name: "Remove my timeline" }));
    await waitFor(() => expect(calls.some((c) => c.url.includes("/timeline/remove"))).toBe(true));
    await waitFor(() => expect(window.localStorage.getItem("pt-timeline-key")).toBeNull());
    expect(window.localStorage.getItem("pt-timeline-key:G-100-25324-425560")).toBeNull();
    expect(await screen.findByText("Add your dates")).toBeInTheDocument();
  });

  it("drops the office and the I-485's own dates for a consular case", async () => {
    render(el());
    await screen.findByText("Question 1 of 15");
    fireEvent.click(screen.getByRole("button", { name: /^A job/ }));
    fireEvent.click(screen.getByRole("button", { name: "Not saying" }));
    fireEvent.click(screen.getByRole("button", { name: /^Consular processing abroad/ }));
    expect(screen.queryByLabelText("USCIS office handling the I-485")).toBeNull();
    expect(screen.queryByLabelText("Biometrics appointment")).toBeNull();
    expect(screen.getByLabelText("National Visa Center case created")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "The interview", hidden: true })).toBeInTheDocument();
  });

  it("offers a picture of a saved timeline, drawn from its dates, and leaves it out where the page makes its own", async () => {
    window.localStorage.setItem("pt-timeline-key", "a".repeat(64));
    mineReply = { input: { fieldOffice: "BOS", i485FiledOn: "2025-05-01", public: true }, caseNumber: null, status: "approved", permFiledOn: null, permCertifiedOn: null };
    const { unmount } = render(el());
    fireEvent.click(await screen.findByRole("button", { name: "Make a picture" }));
    expect(await screen.findByRole("img", { name: /^Picture of the I-485 timeline\. \S+ days since it was filed on May 1, 2025\. At the Boston, Massachusetts field office/ }, { timeout: 5_000 })).toBeInTheDocument();
    unmount();
    render(<ShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" picture={false} />);
    expect(await screen.findByText("Your timeline")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Make a picture" })).toBeNull();
  });

  describe("a reading from a USCIS account asks its own yes first (plan M)", () => {
    const READING = {
      route: "adjustment" as const,
      i485FiledOn: "2026-03-02",
      i485Center: "NSC",
      accountEvents: [
        { on: "2026-03-04", form: "i485" as const, code: "IAF" },
        { on: "2026-06-01", form: "i485" as const, code: "FTA0" },
      ],
    };
    const CONSENT = { label: "Save the updates from my USCIS account with my timeline", note: "What's kept, and how to delete it." };
    const withReading = () => (
      <ShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" prefill={READING} consent={CONSENT} picture={false} />
    );

    it("starts unticked, with its line on what's kept, and sends nothing until it's ticked", async () => {
      render(withReading());
      await lastStep();
      const yes = await screen.findByRole("checkbox", { name: CONSENT.label });
      expect(yes).not.toBeChecked();
      expect(yes).toHaveAccessibleDescription(CONSENT.note);
      fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/Tick the box/);
      expect(saveCall()).toBeUndefined();

      const before = Date.now();
      fireEvent.click(yes);
      const after = Date.now();
      fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
      await waitFor(() => expect(saveCall()).toBeDefined());
      expect(saveCall()!.body).toMatchObject({ i485FiledOn: "2026-03-02", i485Center: "NSC", accountEvents: READING.accountEvents });
      // The tick's own time goes with the save, so the timeline keeps when the box was ticked.
      const sent = (saveCall()!.body as { readerConsentAt?: number }).readerConsentAt;
      expect(sent).toBeGreaterThanOrEqual(before);
      expect(sent).toBeLessThanOrEqual(after);
    });

    it("asks again for a new reading", async () => {
      const { rerender } = render(withReading());
      await lastStep();
      fireEvent.click(await screen.findByRole("checkbox", { name: CONSENT.label }));
      expect(screen.getByRole("checkbox", { name: CONSENT.label })).toBeChecked();
      rerender(
        <ShareTimeline
          sharePath="/green-card-timelines"
          shareLabel="the green card timelines"
          prefill={{ ...READING, accountEvents: [...READING.accountEvents, { on: "2026-08-10", form: "i485", code: "IK1" }] }}
          consent={CONSENT}
          picture={false}
        />,
      );
      await waitFor(() => expect(screen.getByRole("checkbox", { name: CONSENT.label })).not.toBeChecked());
    });

    it("isn't asked on a form with no reading in it", async () => {
      render(el());
      await screen.findByText("Add your dates");
      expect(screen.queryByRole("checkbox", { name: /USCIS account/ })).toBeNull();
    });
  });

  it("offers no picture before anything is saved", async () => {
    render(el());
    await screen.findByText("Add your dates");
    expect(screen.queryByRole("button", { name: "Make a picture" })).toBeNull();
  });

  it("opens on the road a link names (an alert or Telegram), and asks only that road's boxes", async () => {
    window.history.replaceState(null, "", "/green-card-timelines?road=family-consular#share");
    try {
      render(<ShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" />);
      await waitFor(() => expect(screen.getByLabelText("I-130 filed")).toBeInTheDocument());
      expect(screen.queryByLabelText("I-140 filed")).toBeNull();
      expect(screen.queryByLabelText("I-485 filed")).toBeNull();
      // The road is known: the form opens on its categories, the family ones alone.
      expect(onView().map((q) => q.textContent)).toEqual(["Which category?"]);
      expect(cards(/^Which category/)).toEqual([
        "Spouse, parent or child under 21 of a US citizen",
        "F1: unmarried son or daughter of a US citizen",
        "F2A: spouse or child of a green card holder",
        "F2B: unmarried son or daughter 21 or older of a green card holder",
        "F3: married son or daughter of a US citizen",
        "F4: brother or sister of a US citizen",
      ]);
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("asks the road when a link's road isn't one it knows", async () => {
    window.history.replaceState(null, "", "/green-card-timelines?road=G-100-25324-425560#share");
    try {
      render(<ShareTimeline sharePath="/green-card-timelines" shareLabel="the green card timelines" />);
      await screen.findByText("Add your dates");
      expect(onView().map((q) => q.textContent)).toEqual(["What is your green card based on?"]);
      expect(screen.getByRole("group", { name: /where does the case go/, hidden: true })).toBeInTheDocument();
      expect(screen.getByLabelText("I-485 filed")).toBeInTheDocument();
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });
});

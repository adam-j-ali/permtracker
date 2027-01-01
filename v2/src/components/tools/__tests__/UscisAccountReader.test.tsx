import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UscisAccountReader } from "../UscisAccountReader";

/**
 * The account reader reads a paste in the browser: each case and its updates by date, with what each code is known
 * to mean, receipts masked, and no request of any kind while it reads.
 */
const PASTE = JSON.stringify({
  receiptNumber: "MSC3590012345",
  formType: "I-485",
  submissionDate: "2026-03-02",
  events: [
    { eventCode: "FTA0", eventDateTime: "2026-06-01T15:00:00Z" },
    { eventCode: "QZ9", eventDateTime: "2026-07-01T15:00:00Z" },
  ],
});

let fetchSpy: ReturnType<typeof vi.fn>;
let beaconSpy: ReturnType<typeof vi.fn>;
const realFetch = global.fetch;

beforeEach(() => {
  fetchSpy = vi.fn();
  beaconSpy = vi.fn();
  global.fetch = fetchSpy as unknown as typeof fetch;
  Object.defineProperty(navigator, "sendBeacon", { value: beaconSpy, configurable: true });
});
afterEach(() => {
  global.fetch = realFetch;
});

describe("the USCIS account reader", () => {
  it("reads a paste on the page, with each code's reading and the receipt masked, and sends nothing", () => {
    const { container } = render(<UscisAccountReader />);
    fireEvent.change(screen.getByLabelText("Paste what your USCIS account shows"), { target: { value: PASTE } });
    expect(screen.getByText("2 updates on 1 case")).toBeTruthy();
    const heading = screen.getByRole("heading", { level: 3 });
    expect(heading.textContent).toContain("I-485");
    expect(heading.textContent).toContain("MSC••••••2345");
    expect(heading.textContent).toContain("National Benefits Center");
    const items = within(screen.getByRole("region", { name: "Your steps, from your account" })).getAllByRole("listitem");
    // Newest first: each row with its day, code, what kind it is and what it means; the received day last.
    expect(items[0]!.textContent).toContain("Not in our list yet");
    expect(items[1]!.textContent).toContain("June 1, 2026");
    expect(items[1]!.textContent).toContain("FTA0");
    expect(items[1]!.textContent).toContain("Database checks received");
    expect(items[1]!.textContent).toContain("Database checks");
    expect(items[1]!.textContent).toContain("USCIS's words");
    expect(items[2]!.textContent).toContain("Received by USCIS");
    // Where the meaning is written down sits with its row.
    expect(screen.getAllByText(/DATABASE CHECKS RECEIVED/)).toHaveLength(1);
    // Beyond the box the person pasted into, the number never appears whole.
    expect(screen.getByTestId("reading").textContent).not.toContain("2690012345");
    expect(container.textContent).toMatch(/digits\.\s+2 updates on 1 case/);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
  });

  it("shows the Eastern time where the account gives a moment, and none for a bare day or a midnight", () => {
    render(<UscisAccountReader />);
    const paste = JSON.stringify({
      receiptNumber: "IOE0000000001",
      formType: "I-485",
      events: [
        { eventCode: "IAF", eventDateTime: "2026-03-04T00:00:00Z" },
        { eventCode: "FTA0", eventDateTime: "2026-06-01T19:15:00Z" },
        { eventCode: "FJ", eventDateTime: "2026-07-01" },
      ],
    });
    fireEvent.change(screen.getByLabelText("Paste what your USCIS account shows"), { target: { value: paste } });
    const items = within(screen.getByRole("region", { name: "Your steps, from your account" })).getAllByRole("listitem");
    expect(items.map((i) => i.textContent?.match(/\d{1,2}:\d{2} [AP]M ET/)?.[0] ?? null)).toEqual([null, "3:15 PM ET", null]);
  });

  it("is marked so analytics never records the paste or the results", () => {
    const { container } = render(<UscisAccountReader />);
    expect(container.firstElementChild?.className).toContain("ph-no-capture");
    expect(screen.getByLabelText("Paste what your USCIS account shows").className).toContain("ph-no-capture");
  });

  it("draws the person's own steps from the day USCIS received it", () => {
    render(<UscisAccountReader />);
    fireEvent.change(screen.getByLabelText("Paste what your USCIS account shows"), { target: { value: PASTE } });
    const road = screen.getByRole("region", { name: "Your steps, from your account" });
    expect(road.textContent).toContain("March 2, 2026");
    expect(road.textContent).toContain("91 days in");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("saves to a timeline only on the person's own tick, and the request names nobody (plan M)", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
    window.localStorage.clear();
    fetchSpy.mockImplementation(async () => new Response(JSON.stringify({ ok: true, status: "pending", message: "Your timeline is saved." }), { status: 200 }));
    // Made-up values, in the shape a whole account response can take: the person's name, A-Number, birthday, address.
    const named = JSON.stringify({
      receiptNumber: "LIN5590000001",
      formType: "I-485",
      submissionDate: "2026-03-02",
      applicantName: "JANE QUINCY SAMPLEPERSON",
      applicant: { aNumber: "A012345678", dateOfBirth: "1988-07-14", mailingAddress: { street: "123 SAMPLE ST", city: "SPRINGFIELD", zipCode: "62701" } },
      groupMembers: [{ code: "SP", fullName: "JOHN SAMPLEPERSON", birthDate: "1987-02-03", updatedAt: "2026-02-01T15:00:00Z" }],
      events: [
        { eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" },
        { eventCode: "FTA0", eventDateTime: "2026-06-01T15:00:00Z" },
      ],
    });
    try {
      render(<UscisAccountReader />);
      fireEvent.change(screen.getByLabelText("Paste what your USCIS account shows"), { target: { value: named } });
      fireEvent.click(screen.getByRole("button", { name: "Add these to my timeline" }));
      // Filled from the reading, the form opens on its last screen: the answers, the box and the save.
      await screen.findByText("Last step");
      const yes = await screen.findByRole("checkbox", { name: "Save the updates from my USCIS account with my timeline" });
      expect(yes).not.toBeChecked();
      expect((yes as HTMLInputElement).getAttribute("aria-describedby")).toBeTruthy();
      const note = document.getElementById((yes as HTMLInputElement).getAttribute("aria-describedby")!)!.textContent!;
      expect(note).toMatch(/never keep your name, A-Number, date of birth, address or receipt number/);
      expect(note).toMatch(/Remove my timeline/);

      fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
      expect(await screen.findByRole("alert")).toHaveTextContent(/Tick the box/);
      expect(fetchSpy).not.toHaveBeenCalled();

      fireEvent.click(yes);
      fireEvent.click(screen.getByRole("button", { name: "Save my timeline" }));
      await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
      const [url, init] = fetchSpy.mock.calls[0] as [string, { body: string }];
      expect(url).toContain("/timeline/save");
      const sent = JSON.parse(init.body) as Record<string, unknown>;
      // The random key and the tick's time are digits by chance ("1987" turned up in a key, Dec 2 2026): each is held
      // to its own shape, and everything else is scanned for the reader's personal details.
      const { key, readerConsentAt, ...rest } = sent;
      expect(key).toMatch(/^[0-9a-f]{64}$/);
      expect(Number.isInteger(readerConsentAt)).toBe(true);
      const scanned = JSON.stringify(rest);
      for (const v of ["JANE", "SAMPLEPERSON", "A012345678", "012345678", "1988", "1987", "SAMPLE ST", "SPRINGFIELD", "62701", "LIN", "5590000001", "SP\""]) {
        expect(scanned, `${v} was sent`).not.toContain(v);
      }
      // The tick's own time rides along (readerConsentAt): the timeline keeps when the box was ticked.
      expect(Object.keys(sent).sort()).toEqual(["accountEvents", "i485Center", "i485FiledOn", "key", "public", "readerConsentAt", "route"]);
      expect(typeof sent.readerConsentAt).toBe("number");
      expect(sent.accountEvents).toEqual([
        { on: "2026-03-04", form: "i485", code: "IAF" },
        { on: "2026-06-01", form: "i485", code: "FTA0" },
      ]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("reads a pasted receipt detail as the office holding the case, linked to its page, and sends nothing", () => {
    // Invented, in the shape of the account's receipt_info answer; the receipt is from the IOE00000000xx family.
    const info = JSON.stringify({
      data: { receipt_details: { receipt_number: "IOE0000000000", form: "I-485", location: "NBC", applicant_name: "EXAMPLE, JANE" } },
    });
    render(<UscisAccountReader />);
    fireEvent.change(screen.getByLabelText("Paste what your USCIS account shows"), { target: { value: info } });
    const reading = screen.getByTestId("reading");
    expect(within(reading).getByRole("heading", { level: 3 }).textContent).toBe("I-485, receipt IOE••••••0000");
    expect(within(reading).getByText("Your case is at")).toBeTruthy();
    expect(within(reading).getByRole("link", { name: "the National Benefits Center" }).getAttribute("href")).toBe("/i485-by-field-office/national-benefits-center");
    expect(reading.textContent).not.toMatch(/0 updates|JANE|IOE0000000000/);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
  });

  it("says it found nothing rather than guessing", () => {
    render(<UscisAccountReader />);
    fireEvent.change(screen.getByLabelText("Paste what your USCIS account shows"), { target: { value: "still waiting, no news" } });
    expect(screen.getByText(/We couldn't find a case in that/)).toBeTruthy();
  });

  it("takes several files at once, reads each, names the one it can't, and a file can be taken out", async () => {
    const times = JSON.stringify({ data: { display_text: "Case decision", ordered_display_text: ["Attend biometrics appointment (if necessary)", "Case decision"], overall: 93, overall_days_remaining: 75, start_date: "2026-03-02" } });
    render(<UscisAccountReader />);
    const files = [
      new File([PASTE], "case.json", { type: "application/json" }),
      new File([times], "MSC3590012345.json", { type: "application/json" }),
      new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4])], "photo.png", { type: "image/png" }),
    ];
    fireEvent.change(screen.getByLabelText("Choose files"), { target: { files } });
    // The estimate's file names the same receipt, so both are one case.
    expect(await screen.findByText("2 updates on 1 case")).toBeTruthy();
    const reading = screen.getByTestId("reading");
    expect(within(reading).getByText(/About 75 days to a decision/)).toBeTruthy();
    expect(screen.getByText(/^photo\.png: That's a picture or a document/)).toBeTruthy();
    expect(document.body.textContent).not.toContain("MSC3590012345");
    fireEvent.click(screen.getByRole("button", { name: "Remove photo.png" }));
    expect(screen.queryByText(/That's a picture or a document/)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
  });

  it("offers a save only for what a save may carry: updates and the I-485's office, never an estimate or a letter", () => {
    render(<UscisAccountReader />);
    const box = screen.getByLabelText("Paste what your USCIS account shows");
    fireEvent.change(box, { target: { value: JSON.stringify({ data: { overall: 9, overall_days_remaining: 4, display_text: "Case decision" } }) } });
    expect(screen.getByText(/About 4 days to a decision/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save to my case" })).toBeNull();
    fireEvent.change(box, { target: { value: PASTE } });
    expect(screen.getByRole("button", { name: "Save to my case" })).toBeTruthy();
  });

  it("an estimate alone says why it can't be saved and what to add, and with its address above it can be", () => {
    render(<UscisAccountReader />);
    const box = screen.getByLabelText("Paste what your USCIS account shows");
    // The answer's own keys, as people post it.
    const answer = JSON.stringify({ data: { display_text: "Interview scheduled", milestone: 24, milestone_days_remaining: 6, ordered_display_text: ["Attend biometrics appointment (if necessary)", "Interview scheduled", "Case decision", "Attend oath ceremony (if approved)"], overall: 93, overall_days_remaining: 75, start_date: "2026-01-21", time_until_case_decision: "3 Months", time_until_next_milestone: "1 Week", outside_normal_processing_time: false, gpt_call_failed: false }, error: null });
    fireEvent.change(box, { target: { value: answer } });
    expect(screen.getByText(/doesn't name its case. To save it, paste the address/)).toBeTruthy();
    fireEvent.change(box, { target: { value: `https://my.uscis.gov/account/case-service/api/cases/N-400/processing_times/IOE0000000012\n${answer}` } });
    expect(screen.queryByText(/doesn't name its case/)).toBeNull();
    expect(screen.getByRole("button", { name: "Save to my case" })).toBeTruthy();
  });

  it("shows the example picture until a paste, then a picture of each form with no receipt number, made without a request", async () => {
    render(<UscisAccountReader />);
    expect(screen.getByRole("img", { name: /^An example picture of the I-485 timeline/ })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Paste what your USCIS account shows"), { target: { value: PASTE } });
    const picture = screen.getByRole("img", { name: /^Picture of the I-485 timeline\. \S+ days since USCIS received the form on March 2, 2026\. At the National Benefits Center\. 2 updates/ });
    expect(picture.textContent).not.toMatch(/MSC|2345|••/);
    expect(picture.textContent).toContain("permtracker.app");
    expect(screen.queryByRole("img", { name: /^An example picture/ })).toBeNull();
    await screen.findByText(/can't make the picture file|Save picture/);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beaconSpy).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from "vitest";

import { parseUscisReading } from "../src/account";
import { DAY, OFF } from "../src/uscis/reading";
import { ALERTS_LINE, NUDGE_LINE, readLine, uscisCardEl } from "../src/uscis/view";

const NOW = Date.UTC(2026, 10, 29, 20);
const server = parseUscisReading({
  open: true,
  on: true,
  consentVersion: "2026-11-29",
  consentedAt: NOW - DAY,
  reads: [{ receipt: "IOE0000000000", form: "I-485", status: "Case Was Received", lastUpdate: { on: "2026-06-01", code: "FTA0" }, readAt: NOW, onCase: true }],
})!;
const handlers = () => ({ onTurnOn: vi.fn(), onTurnOff: vi.fn(), onOpenAccount: vi.fn(), onNudge: vi.fn() });

describe("the USCIS account card", () => {
  it("asks first: the consent line word for word, unticked, and nothing turns on until it's ticked", () => {
    const h = handlers();
    const card = uscisCardEl(document, { ...server, on: false }, OFF, NOW, h);
    const box = card.querySelector<HTMLInputElement>("#uscis-consent")!;
    expect(box.checked).toBe(false);
    expect(card.querySelector('label[for="uscis-consent"]')?.textContent).toBe(
      "Read my USCIS account in this browser. USCIS's account terms say you won't use a third-party tool to reach your account, and USCIS can close an account that does. It's your choice.",
    );
    const on = card.querySelector<HTMLButtonElement>("button")!;
    expect(on.disabled).toBe(true);
    on.click();
    expect(h.onTurnOn).not.toHaveBeenCalled();
    box.checked = true;
    box.dispatchEvent(new Event("change"));
    on.click();
    expect(h.onTurnOn).toHaveBeenCalledOnce();
  });

  it("once on, says what was read and when, where status changes come from, and offers off and delete", () => {
    const h = handlers();
    const card = uscisCardEl(document, server, { ...OFF, on: true, lastReadAt: NOW }, NOW, h);
    expect(card.textContent).toContain("Last read");
    expect(card.textContent).toContain(ALERTS_LINE);
    expect(card.textContent).not.toContain(NUDGE_LINE);
    expect(card.querySelector("li")?.textContent).toBe("I-485 IOE0000000000, Case Was Received, newest update FTA0 on Jun 1, 2026");
    const buttons = [...card.querySelectorAll("button")].map((b) => b.textContent);
    expect(buttons).toEqual(["Open my USCIS account", "Turn off", "Turn off and delete what it saved"]);
    [...card.querySelectorAll("button")][2]!.click();
    expect(h.onTurnOff).toHaveBeenCalledWith(true, expect.anything());
  });

  it("nudges once the details are over a week old, and the reminder can be turned off", () => {
    const h = handlers();
    const card = uscisCardEl(document, server, { ...OFF, on: true, lastReadAt: NOW - 8 * DAY }, NOW, h);
    expect(card.textContent).toContain(NUDGE_LINE);
    const box = card.querySelector<HTMLInputElement>("#uscis-nudge")!;
    expect(box.checked).toBe(true);
    box.checked = false;
    box.dispatchEvent(new Event("change"));
    expect(h.onNudge).toHaveBeenCalledWith(false);
  });

  it("reads a line plainly without a status or an update", () => {
    expect(readLine({ receipt: "EAC3512345678", form: null, status: null, lastUpdate: null, readAt: NOW, onCase: false })).toBe("Receipt EAC3512345678");
    expect(parseUscisReading({ open: true })).toBeNull();
  });
});

// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";

import { goQuiet, isBusy, isTheMoment, keepAsk, mayAskAccount, QUIET_MS, readAsk, withDay, withShowing, type AskMoment } from "../whenToAsk";

const NOW = Date.parse("2027-01-05T15:00:00Z");
const DAY = 86_400_000;
const FRESH = { days: 1, lastDay: "2027-01-05", shown: 0, shownOn: "" };

const at = (m: Partial<AskMoment>): AskMoment => ({
  now: NOW,
  today: "2027-01-05",
  path: "/dashboard",
  quietUntil: 0,
  record: FRESH,
  newsAt: null,
  secondsHere: 0,
  ...m,
});

describe("when the rating box may come up", () => {
  it("comes after good news on any page, once the news has had a moment, and not much later", () => {
    const news = (ago: number) => isTheMoment(at({ path: "/cases/abc", newsAt: NOW - ago }));
    expect(news(1_000)).toBe(false);
    expect(news(5_000)).toBe(true);
    expect(news(11 * 60_000)).toBe(false);
  });

  it("with no news, waits for a third day of use and a minute on a main page", () => {
    const third = { ...FRESH, days: 3 };
    for (const path of ["/dashboard", "/cases", "/calendar", "/timeline"]) {
      expect(isTheMoment(at({ path, record: third, secondsHere: 60 }))).toBe(true);
    }
    expect(isTheMoment(at({ record: { ...FRESH, days: 2 }, secondsHere: 60 }))).toBe(false);
    expect(isTheMoment(at({ record: third, secondsHere: 59 }))).toBe(false);
    expect(isTheMoment(at({ path: "/settings", record: third, secondsHere: 60 }))).toBe(false);
  });

  it("counts separate days, not visits", () => {
    const once = withDay({ days: 0, lastDay: "", shown: 0, shownOn: "" }, "2027-01-05");
    expect(withDay(once, "2027-01-05").days).toBe(1);
    expect(withDay(withDay(once, "2027-01-09"), "2027-02-01").days).toBe(3);
  });

  it("never comes on the case forms, while it's quiet, or twice in a day", () => {
    const newsAt = NOW - 5_000;
    expect(isTheMoment(at({ path: "/cases/new", newsAt }))).toBe(false);
    expect(isTheMoment(at({ path: "/cases/abc/edit", newsAt }))).toBe(false);
    expect(isTheMoment(at({ quietUntil: NOW + 1, newsAt }))).toBe(false);
    expect(isTheMoment(at({ record: { ...FRESH, shownOn: "2027-01-05" }, newsAt }))).toBe(false);
  });

  it("goes quiet at the second showing left alone, or at the first while no count may be kept", () => {
    const first = withShowing(FRESH, "2027-01-05", true);
    expect(first.quiet).toBe(false);
    expect(withShowing(first.record, "2027-01-06", true).quiet).toBe(true);
    expect(withShowing(FRESH, "2027-01-05", false).quiet).toBe(true);
  });

  it("never asks an account under a day old, or one that has rated", () => {
    expect(mayAskAccount({ since: NOW - DAY + 1, rated: false }, NOW)).toBe(false);
    expect(mayAskAccount({ since: NOW - DAY, rated: false }, NOW)).toBe(true);
    expect(mayAskAccount({ since: NOW - 90 * DAY, rated: true }, NOW)).toBe(false);
  });
});

describe("what this browser remembers", () => {
  afterEach(() => window.localStorage.clear());

  it("keeps the key the old box used, so a close made before still holds", () => {
    window.localStorage.setItem("pt-review-ask-quiet-until", String(NOW + 5));
    expect(readAsk()?.quietUntil).toBe(NOW + 5);
    goQuiet(NOW);
    expect(readAsk()?.quietUntil).toBe(NOW + QUIET_MS);
  });

  it("keeps the record, and starts again on one it can't read", () => {
    keepAsk({ ...FRESH, days: 2 }, true);
    expect(readAsk(true)?.record.days).toBe(2);
    window.localStorage.setItem("pt-review-ask", "{");
    expect(readAsk(true)?.record.days).toBe(0);
  });

  it("writes and reads no count while none may be kept", () => {
    expect(keepAsk({ ...FRESH, days: 2 }, false)).toBe(true);
    expect(window.localStorage.getItem("pt-review-ask")).toBeNull();
    window.localStorage.setItem("pt-review-ask", JSON.stringify({ ...FRESH, days: 3 }));
    expect(readAsk(false)?.record.days).toBe(0);
  });
});

describe("when the person is in the middle of something", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    document.body.className = "";
  });
  const page = (html: string) => {
    document.body.innerHTML = html;
    return isBusy(document, document.getElementById("ask"));
  };

  it("is free on a plain page, with a closed dialog, an empty box and a hidden panel", () => {
    expect(page(`<main><p>Your case</p><input type="text"><input type="checkbox" value="on"></main>
      <div role="dialog" data-state="closed"></div><div role="dialog" style="visibility:hidden"></div>`)).toBe(false);
  });

  it.each([
    ["a dialog, the chat or the sign-out warning", `<div role="dialog"></div>`],
    ["an open menu", `<div role="menu" data-state="open"></div>`],
    ["the phone's menu", `<button aria-controls="app-mobile-menu" aria-expanded="true"></button>`],
    ["a milestone card still open", `<main><section data-milestone="perm"></section></main>`],
    ["selected cases", `<div data-testid="selection-bar"></div>`],
    ["a toast", `<ol><li data-sonner-toast=""></li></ol>`],
    ["another notice", `<div data-notice=""></div>`],
    ["words typed and not sent", `<main><textarea>half a note</textarea></main>`],
  ])("is busy with %s", (_, html) => {
    expect(page(html)).toBe(true);
  });

  it("is busy with the cursor in a field, and during the tour, but not with it in the box itself", () => {
    document.body.innerHTML = `<main><input id="field"></main><section id="ask"><button id="five">5</button></section>`;
    const own = document.getElementById("ask");
    document.getElementById("field")!.focus();
    expect(isBusy(document, own)).toBe(true);
    document.getElementById("five")!.focus();
    expect(isBusy(document, own)).toBe(false);
    document.body.classList.add("driver-active");
    expect(isBusy(document, own)).toBe(true);
  });
});

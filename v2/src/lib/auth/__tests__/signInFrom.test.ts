import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { afterSignIn } from "../returnTo";
import { loginHrefWithReturn, noteSignInPress } from "../signInFrom";

/** "Sign in" on a public page comes back to that page, and a link that says where it leads is left alone. */

const press = (href: string, init: MouseEventInit = {}) => {
  document.body.innerHTML = `<a href="${href}"><span>Sign in</span></a>`;
  document.querySelector("span")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...init }));
};
const at = (path: string) => window.history.replaceState({}, "", path);

beforeEach(() => {
  document.addEventListener("click", noteSignInPress, true);
});
afterEach(() => {
  document.removeEventListener("click", noteSignInPress, true);
  loginHrefWithReturn("");
  at("/");
});

describe("the page Sign in was pressed on", () => {
  it("is where sign-in ends, with its search and section", () => {
    at("/visa-bulletin?country=india#table");
    press("/login");
    const href = loginHrefWithReturn("")!;
    expect(href).toBe("/login?next=%2Fvisa-bulletin%3Fcountry%3Dindia%23table");
    expect(afterSignIn("login", href.slice("/login".length), "")).toBe("/visa-bulletin?country=india#table");
  });

  it("is read once", () => {
    at("/visa-bulletin");
    press("/login");
    expect(loginHrefWithReturn("")).not.toBeNull();
    expect(loginHrefWithReturn("")).toBeNull();
  });

  it("is never one whose address holds a receipt or a key, and a press there clears an earlier one", () => {
    const held = [
      "/uscis-case-status?receipt=IOE0000000001",
      "/uscis-case-status?receipt=",
      "/review?t=abc123",
      "/prefs?token=abc123",
      "/a-page?KEY=abc123",
      "/uscis-case-status?receipt=ioe%2A000000001&form=I-485",
      "/search?q=IOE0000000001",
      "/search?q=my+case+ioe0000000001",
      "/search?q=IOE-00-000-00001",
    ];
    for (const address of held) {
      at("/visa-bulletin");
      press("/login");
      at(address);
      press("/login");
      expect(loginHrefWithReturn(""), address).toBeNull();
    }
    at("/search?q=token+ring&state=TX");
    press("/login");
    expect(loginHrefWithReturn("")).not.toBeNull();
  });

  it("is never the homepage or a sign-in page, and a press there clears an earlier one", () => {
    for (const path of ["/", "/signup", "/reset-password"]) {
      at("/visa-bulletin");
      press("/login");
      at(path);
      press("/login");
      expect(loginHrefWithReturn(""), path).toBeNull();
    }
  });

  it("leaves a link that says where it leads, another link, and a new tab", () => {
    at("/visa-bulletin");
    press("/login?next=%2Fdashboard");
    press("/login?road=G-100-26059-671463");
    press("/signup");
    press("/login", { metaKey: true });
    expect(loginHrefWithReturn("")).toBeNull();
  });

  it("gives way to a destination already on the sign-in address, and keeps the rest of it", () => {
    for (const search of ["?next=%2Fsettings", "?road=G-100-26059-671463", "?calc=2026-01-15"]) {
      at("/visa-bulletin");
      press("/login");
      expect(loginHrefWithReturn(search), search).toBeNull();
    }
    at("/visa-bulletin");
    press("/login");
    expect(loginHrefWithReturn("?locked=1")).toBe("/login?locked=1&next=%2Fvisa-bulletin");
  });

  it("drops an invitation key from the page's address", () => {
    at(`/visa-bulletin#pcl_${"a".repeat(40)}`);
    press("/login");
    expect(loginHrefWithReturn("")).toBe("/login?next=%2Fvisa-bulletin");
  });
});

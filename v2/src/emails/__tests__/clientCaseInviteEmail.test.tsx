// @vitest-environment jsdom
/**
 * The email inviting a client to see a case an account keeps for them (convex/clientCaseLinks.ts). It names who asked
 * and the case by its employer and job title, says what accepting means as the Privacy Policy does, carries one button
 * to the invitation's page (the key after the `#`) and no other way into the app, and says what happens if it's
 * ignored. The plain-text part says the same.
 */
import { render } from "react-email";
import { describe, expect, it } from "vitest";

import { clientAcceptUrl, clientInviteSubject, inviteText } from "@convex/lib/clientCaseLinks";
import { ClientCaseInvite } from "../ClientCaseInvite";

const KEY = `pcl_${"aB3".repeat(13)}x`;
const ACCEPT = clientAcceptUrl(KEY);
const props = { inviter: "Jordan Lee", caseLine: "Robotics Engineer at ACME Robotics", acceptUrl: ACCEPT, worksUntil: "December 21, 2026" };

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const wordsOf = (html: string) => (parse(html).body.textContent ?? "").replace(/\s+/g, " ");
const linksOf = (html: string) =>
  [...parse(html).querySelectorAll("a")].map((a) => ({ href: a.getAttribute("href") ?? "", text: (a.textContent ?? "").trim() }));

describe("the client's invitation", () => {
  it("names who asked and the case, says what accepting means, above one button to the invitation's page", async () => {
    const html = await render(ClientCaseInvite(props));
    const text = wordsOf(html);
    expect(text).toContain("Robotics Engineer at ACME Robotics");
    expect(text).toContain("Jordan Lee keeps this case for you on PERM Tracker and invited you to see the case in your own account.");
    expect(text).toContain("the case shows in your account, read-only");
    expect(text).toContain("Jordan Lee sees only that you accepted, never anything else in your account.");
    expect(text).toContain("Either of you can end the link at any time.");
    expect(linksOf(html).filter((a) => a.href === ACCEPT)).toEqual([{ href: ACCEPT, text: "See the invitation" }]);
    expect(ACCEPT).toBe(`https://permtracker.app/cases/shared/accept#${KEY}`);
  });

  it("says how long it works and what happens if it's ignored or declined", async () => {
    const text = wordsOf(await render(ClientCaseInvite(props)));
    // Only an account on the invited address can accept (convex/clientCaseLinks.ts accept), so the email says so.
    expect(text).toContain("sign in to PERM Tracker with this email address");
    expect(text).toContain("The link works until December 21, 2026.");
    expect(text).toContain("If you don’t want to see this case, ignore this email. Nothing more will be sent");
    expect(text).toContain("decline it with one click");
  });

  it("carries no other link into the app or its settings", async () => {
    const hrefs = linksOf(await render(ClientCaseInvite(props))).map((a) => a.href);
    expect(hrefs.filter((h) => /\/settings|\/dashboard|\/cases\//.test(h))).toEqual([ACCEPT]);
  });

  it("keeps an address as it is when it opens a sentence, and capitalises a name", async () => {
    const byAddress = wordsOf(await render(ClientCaseInvite({ ...props, inviter: "office@firm.example" })));
    expect(byAddress).toContain("office@firm.example keeps this case for you");
    const unnamed = wordsOf(await render(ClientCaseInvite({ ...props, inviter: "a PERM Tracker user" })));
    expect(unnamed).toContain("A PERM Tracker user keeps this case for you");
    expect(clientInviteSubject("office@firm.example")).toBe("office@firm.example invited you to see a case on PERM Tracker");
    expect(clientInviteSubject("a PERM Tracker user")).toBe("A PERM Tracker user invited you to see a case on PERM Tracker");
  });

  it("says the same in plain text", () => {
    const text = inviteText(props.inviter, props.caseLine, ACCEPT, props.worksUntil);
    expect(text).toContain("A case shared with you: Robotics Engineer at ACME Robotics");
    expect(text).toContain(ACCEPT);
    expect(text).toContain("Jordan Lee sees only that you accepted, never anything else in your account.");
    expect(text).toContain("The link works until December 21, 2026.");
    expect(text).not.toMatch(/!|—/);
  });

  it("says a person shared their own case when it's theirs, in both parts and the subject", async () => {
    const opening = "Jordan Lee shared their own case on PERM Tracker with you, to see in your own account.";
    const html = wordsOf(await render(ClientCaseInvite({ ...props, own: true })));
    const text = inviteText(props.inviter, props.caseLine, ACCEPT, props.worksUntil, true);
    for (const part of [html, text]) {
      expect(part).toContain(opening);
      expect(part).not.toContain("keeps this case for you");
    }
    expect(clientInviteSubject("Jordan Lee", true)).toBe("Jordan Lee invited you to see their case on PERM Tracker");
  });
});

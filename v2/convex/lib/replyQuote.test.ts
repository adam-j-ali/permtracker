import { describe, expect, it } from "vitest";

import { QUOTE_MAX, quoteAsText, replyQuoteOf, replySubject } from "./replyQuote";

/** A support reply quotes the person's own message under it, dated in Eastern time, without older mail it quoted. */
describe("replyQuoteOf", () => {
  const AT = Date.UTC(2026, 11, 11, 3, 30); // 10:30 PM Eastern on December 10

  it("quotes the plain text, dated on the Eastern day it came", () => {
    // Arrange, Act
    const q = replyQuoteOf({ bodyText: "Hi,\nMy case shows nothing since May.\n\nThanks", _creationTime: AT }, "Maria");
    // Assert
    expect(q).toEqual({ intro: "On December 10, 2026, Maria wrote:", text: "Hi,\nMy case shows nothing since May.\n\nThanks" });
  });

  it("reads the HTML when there's no plain text", () => {
    const q = replyQuoteOf({ bodyHtml: "<div>Hi &amp; hello</div><p>Second line<br>third</p>", _creationTime: AT }, "Sam");
    expect(q!.text).toBe("Hi & hello\nSecond line\nthird");
  });

  it("leaves out older mail the person quoted", () => {
    const q = replyQuoteOf({ bodyText: "Still waiting.\n\nOn Dec 1, 2026, PERM Tracker wrote:\n> Earlier reply", _creationTime: AT }, "Li");
    expect(q!.text).toBe("Still waiting.");
  });

  it("shortens a long message at a line and says so", () => {
    const long = Array.from({ length: 200 }, (_, i) => `Line ${i} of a long message`).join("\n");
    const q = replyQuoteOf({ bodyText: long, _creationTime: AT }, "Ana")!;
    expect(q.text.length).toBeLessThanOrEqual(QUOTE_MAX + 60);
    expect(q.text.endsWith("[The rest of the message is shortened here.]")).toBe(true);
  });

  it("quotes nothing for an empty message", () => {
    expect(replyQuoteOf({ bodyText: "  \n ", _creationTime: AT }, "X")).toBeNull();
    expect(replyQuoteOf({ _creationTime: AT }, "X")).toBeNull();
  });

  it("marks each line in the plain-text email", () => {
    expect(quoteAsText({ intro: "On December 10, 2026, Maria wrote:", text: "One\n\nTwo" })).toBe(
      "On December 10, 2026, Maria wrote:\n> One\n>\n> Two",
    );
  });

  it("decodes each entity once, so an escaped entity stays as typed, and leaves no tag behind", () => {
    const q = replyQuoteOf(
      { bodyHtml: "<p>I typed &amp;lt;b&amp;gt; and 5 &lt; 6</p><scr<script>x</script>ipt>alert(1)</p>", _creationTime: Date.UTC(2026, 11, 10, 15) },
      "Maria",
    );
    expect(q?.text).toContain("I typed &lt;b&gt; and 5 < 6");
    expect(q?.text).not.toMatch(/<[a-z/]/i);
  });

  // In each of these, taking one tag out joins two halves into a new tag (code scanning #41).
  it.each([
    ["a script block split by another", "Hi<scr<script></script>ipt>alert(1)</script> there"],
    ["a script block split by a plain tag", "Hi<scr<b></b>ipt>alert(1)</scr<i></i>ipt> there"],
    ["a tag split by a script block", "Hi<<script>x</script>script>alert(1)<</b>/script> there"],
    ["a style block split by another", "Hi<sty<style>a{}</style>le>b{}</style> there"],
    ["nested halves several deep", "Hi<<<b></b>b></b>script>alert(1)<</b>/script> there"],
    ["a script block with spaces in its end tag", "Hi<script>x</script >< <b></b>script> there"],
  ])("leaves no tag behind from %s", (_, bodyHtml) => {
    // Arrange, Act
    const q = replyQuoteOf({ bodyHtml, _creationTime: AT }, "Maria");
    // Assert
    expect(q?.text).toMatch(/^Hi/);
    expect(q?.text).toMatch(/there$/);
    expect(q?.text).not.toMatch(/<\s*(script|style)/i);
    expect(q?.text).not.toMatch(/<[a-z/!]/i);
  });

  it.each([
    ["Outlook's rule and header", "________________________________\r\nFrom: A <a@example.com>\r\nSent: Friday, 25 December 2026 17:30:09\r\nTo: B"],
    ["Outlook's header alone", "From: A <a@example.com>\nDate: Friday, December 25, 2026\nTo: B"],
    ["the older marker", "-----Original Message-----\nFrom: A"],
  ])("leaves out the older mail after %s", (_, older) => {
    // Arrange, Act
    const q = replyQuoteOf({ bodyText: `Please raise it to 500.\r\n\r\nMaria\r\n\r\n${older}\r\n\r\nOur last answer`, _creationTime: AT }, "Maria");
    // Assert
    expect(q?.text).toBe("Please raise it to 500.\n\nMaria");
  });

  it("keeps a person's own line that starts with From, and a short rule of their own", () => {
    // Arrange, Act
    const q = replyQuoteOf({ bodyText: "From: March to June nothing moved.\n____\nIs that normal?", _creationTime: AT }, "Maria");
    // Assert
    expect(q?.text).toBe("From: March to June nothing moved.\n____\nIs that normal?");
  });

  it("drops an email's invisible padding", () => {
    // Arrange, Act
    const q = replyQuoteOf({ bodyText: "Hi\u200c\u034f\ufeff \u200c\u034f\ufeff\nthere", _creationTime: AT }, "Maria");
    // Assert
    expect(q?.text).toBe("Hi\nthere");
  });
});

describe("replySubject", () => {
  it.each([
    ["My case", "Re: My case"],
    ["Re: My case", "Re: My case"],
    ["Re: RE: re:My case", "Re: My case"],
    ["Regarding my case", "Re: Regarding my case"],
  ])("puts one Re: in front of %s", (given, expected) => {
    expect(replySubject(given)).toBe(expected);
  });
});

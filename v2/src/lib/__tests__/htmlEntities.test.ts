import { describe, expect, it } from "vitest";

import { plainAmpersands, plainPunctuation } from "../htmlEntities";

describe("plainAmpersands", () => {
  it("reads an ampersand DOL's file escaped, once or twice, in either case", () => {
    expect(plainAmpersands("DELOITTE &amp; TOUCHE LLP")).toBe("DELOITTE & TOUCHE LLP");
    expect(plainAmpersands("DELOITTE &AMP; TOUCHE LLP")).toBe("DELOITTE & TOUCHE LLP");
    expect(plainAmpersands("JPMORGAN CHASE &amp;amp; CO.")).toBe("JPMORGAN CHASE & CO.");
  });

  it("leaves an ordinary name alone", () => {
    expect(plainAmpersands("AT&T Services, Inc.")).toBe("AT&T Services, Inc.");
  });
});

describe("plainPunctuation", () => {
  it("repairs a dash DOL's file holds as three letters", () => {
    expect(plainPunctuation("Amusement & Recreation Attendant â€“ Carnival")).toBe("Amusement & Recreation Attendant – Carnival");
    expect(plainPunctuation("Animation Tools Engineer â€“ Automation")).toBe("Animation Tools Engineer – Automation");
    expect(plainPunctuation("Associate, Banker â€“ Financing Group")).toBe("Associate, Banker – Financing Group");
  });

  it("leaves a title that was never broken", () => {
    expect(plainPunctuation("Château Manager – Guest Services")).toBe("Château Manager – Guest Services");
  });
});

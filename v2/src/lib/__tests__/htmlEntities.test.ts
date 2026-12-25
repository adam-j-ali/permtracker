import { describe, expect, it } from "vitest";

import { plainAmpersands } from "../htmlEntities";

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

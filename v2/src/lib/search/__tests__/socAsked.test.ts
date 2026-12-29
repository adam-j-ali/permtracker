import { describe, expect, it } from "vitest";

import { replacementsOf } from "@/lib/socCrosswalk";
import { socAsked } from "../socAsked";

describe("a line that asks about a code", () => {
  const href = (line: string) => socAsked(line, [{ title: "Software Engineer", href: "/soc-codes/software-engineer" }])?.href;

  it("opens the page that answers it", () => {
    expect(href("15-1252")).toBe("/soc-codes/15-1252");
    expect(href("what is SOC code 15-1252")).toBe("/soc-codes/15-1252");
    expect(href("15 1132 soc code")).toBe("/soc-codes/15-1132");
    expect(href("15-1252 soc code wage level")).toBe("/tools/wage-levels?soc=15-1252");
    expect(href("software engineer soc code")).toBe("/soc-codes/software-engineer");
    expect(href("soc code for a nurse manager")).toBe("/soc-codes?q=nurse%20manager");
  });

  it("leaves case numbers, receipts and ordinary words alone", () => {
    for (const line of ["G-100-24036-692547", "151252", "software engineer", "i-485 123456", "what's my soc code"]) expect(href(line), line).toBeUndefined();
  });

  it("knows which 2010 codes BLS replaced", () => {
    expect(replacementsOf("15-1121")).toEqual(["15-1211"]);
    expect(replacementsOf("15-1132")).toEqual(["15-1252", "15-1253"]);
    expect(replacementsOf("15-1252")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";

import { buttonVariants } from "../button";

/** A link styled as a button: a class passed in replaces the button's own, never sits beside it. */
describe("buttonVariants", () => {
  it("lets a passed class win over the one it conflicts with", () => {
    const cls = buttonVariants({ variant: "outline", size: "lg", className: "h-auto justify-between whitespace-normal" }).split(" ");
    for (const c of ["h-auto", "justify-between", "whitespace-normal"]) expect(cls).toContain(c);
    for (const c of ["h-12", "justify-center", "whitespace-nowrap"]) expect(cls).not.toContain(c);
  });
});

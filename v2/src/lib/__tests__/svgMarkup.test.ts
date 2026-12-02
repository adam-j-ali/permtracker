import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BriefcaseIcon, BuildingsIcon, ScalesIcon, CheckCircleIcon, ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { svgMarkup } from "../svgMarkup";

/**
 * The share cards draw a Phosphor icon as an SVG img without `react-dom/server` (Next refuses it in a route's module
 * graph): `svgMarkup` must write exactly what React's own server renderer writes, for every weight.
 */
const WEIGHTS = ["thin", "light", "regular", "bold", "fill", "duotone"] as const;

describe("svgMarkup", () => {
  it("writes a Phosphor icon exactly as React's server renderer does, in every weight", () => {
    for (const Icon of [BriefcaseIcon, BuildingsIcon, ScalesIcon, CheckCircleIcon, ArrowRightIcon]) {
      for (const weight of WEIGHTS) {
        const el = createElement(Icon, { size: 96, weight, color: "#111111" });
        expect(svgMarkup(el), `${Icon.displayName} ${weight}`).toBe(renderToStaticMarkup(el));
      }
    }
  });

  it("escapes text and attribute values, and drops empty props", () => {
    const el = createElement("svg", { "data-x": 'a"b<c', fill: undefined, title: null }, createElement("title", null, "A & B"));
    expect(svgMarkup(el)).toBe(renderToStaticMarkup(el));
  });

  it("refuses what it can't draw rather than writing something wrong", () => {
    const withHook = { $$typeof: Symbol.for("react.context") };
    expect(() => svgMarkup(createElement(withHook as never))).toThrow(/can't draw/);
  });
});

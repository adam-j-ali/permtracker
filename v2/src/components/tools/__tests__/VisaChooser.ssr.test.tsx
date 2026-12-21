import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { VisaChooser } from "../VisaChooser";

/** The quiz's first question is in the server's HTML, whole and showing: nothing above the fold waits for scripts. */
describe("VisaChooser on the server", () => {
  it("renders the first question with every choice, its progress and its Next", () => {
    const html = renderToStaticMarkup(<VisaChooser />);
    expect(html).toContain("Who would sponsor you?");
    expect(html).toContain("Question 1 of 4");
    expect(html.match(/type="radio"/g)).toHaveLength(4);
    expect(html).toContain(">Next");
    expect(html).not.toMatch(/opacity:\s*0|visibility:\s*hidden/);
  });

  it("starts the self-petition page's quiz with its own answer picked", () => {
    const html = renderToStaticMarkup(<VisaChooser sponsor="self" />);
    expect(html).toContain("Question 1 of 3");
    const picked = html.match(/<input[^>]*checked=""[^>]*>/g) ?? [];
    expect(picked).toHaveLength(1);
    expect(picked[0]).toContain('value="self"');
  });
});

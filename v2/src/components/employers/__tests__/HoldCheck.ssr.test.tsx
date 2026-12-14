import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HoldCheck } from "../HoldCheck";

/**
 * The hold check is the under-review page's first screen, so the server's HTML must carry it whole: the labelled
 * box, visible before any script runs, and the empty answer region a screen reader is told about when it fills.
 */
describe("the hold check, as the server draws it", () => {
  it("draws the labelled box and an empty answer region, nothing hidden", () => {
    // Act
    const html = renderToStaticMarkup(<HoldCheck employers={[]} alsoHeld={[]} asOf="2026-12-13" logFrom="2026-08-27" />);
    // Assert
    expect(html).toMatch(/<label[^>]*>Employer name<\/label>/);
    expect(html).toMatch(/<input[^>]*name="employer"[^>]*autoComplete="off"|<input[^>]*autocomplete="off"[^>]*name="employer"/i);
    expect(html).toMatch(/<div role="status" data-hold-answer=""><\/div>/);
    expect(html).not.toMatch(/opacity:\s*0|visibility:\s*hidden/);
  });
});

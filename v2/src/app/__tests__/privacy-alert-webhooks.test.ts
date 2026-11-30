import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { WEBHOOK_EVENTS } from "@convex/lib/webhookSign";

/**
 * The Privacy Policy says, where it describes API webhooks, that the receipt alerts and block follows a person
 * confirms can go to their webhook addresses too (approved as written, Nov 29 2026), and the feature it describes is
 * there: the two events an endpoint can ask for.
 */

const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8").replace(/\s+/g, " ");

const START = "If you register a webhook, its address, the events it receives";
const item = page.includes(START) ? page.slice(page.indexOf(START), page.indexOf("</li>", page.indexOf(START))) : "";

describe("the privacy page and alerts sent to webhooks", () => {
  it("says it in the webhook item, in the approved words", () => {
    expect(item).not.toBe("");
    expect(item).toContain(
      "If you use API webhooks, the receipt alerts and block follows you confirm can also be sent to your webhook addresses",
    );
  });

  it("describes a feature that exists", () => {
    expect(WEBHOOK_EVENTS).toContain("receipt.status_changed");
    expect(WEBHOOK_EVENTS).toContain("receipt_block.updated");
  });
});

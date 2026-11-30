import { expect, test as base } from "@playwright/test";

import { sendAuditKeyOnCheckedRoutes } from "../../scripts/lib_audit_routes.mjs";

/**
 * Playwright's own `test`, with one difference: every browser context sends the audit key on the data routes behind
 * Cloudflare's browser check (scripts/lib_audit_routes.mjs), so a flow that sorts, pages or filters a list on the live
 * site reads the list rather than Cloudflare's challenge. Pages and every other request go as a person's would.
 */
export const test = base.extend({
  context: async ({ context, baseURL }, provide) => {
    await sendAuditKeyOnCheckedRoutes(context, baseURL ?? "http://localhost:3000");
    await provide(context);
  },
});

export { expect };

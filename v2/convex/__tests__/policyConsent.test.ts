/**
 * Active consent today: the later dates change (LATER_DATES_VERSION, Dec 2 2026) is the newest, so an account that
 * hasn't accepted it is asked, with every change's sentence since the version it last accepted, and one that has isn't; the change email
 * can't be started for the baseline. The rest of the behaviour after a bump is held in policyConsentBumped.test.ts.
 */
import { afterEach, describe, expect, it } from "vitest";

import { settleScheduled, trackedTestContext } from "../../test-utils/convexSettle";
import { createAuthenticatedContext } from "../../test-utils/convex";
import { api, internal } from "../_generated/api";
import { POLICY_BASELINE_VERSION, POLICY_CHANGE_SUMMARIES, POLICY_CONSENT_VERSION, RECEIPT_NEWS_VERSION } from "../lib/policyConsent";

afterEach(async () => {
  await settleScheduled();
});

describe("active consent today", () => {
  it("asks an account that hasn't accepted the current version, telling it what changed", async () => {
    const t = trackedTestContext();
    const user = await createAuthenticatedContext(t);
    expect(await user.query(api.policyConsent.myStatus, {})).toEqual({
      needed: true,
      version: POLICY_CONSENT_VERSION,
      summary: `${POLICY_CHANGE_SUMMARIES[RECEIPT_NEWS_VERSION]} ${POLICY_CHANGE_SUMMARIES[POLICY_CONSENT_VERSION]}`,
    });
  });

  it("tells an account that accepted the receipt news change only what changed since", async () => {
    const t = trackedTestContext();
    const user = await createAuthenticatedContext(t);
    await t.run((ctx) => ctx.db.patch(user.userId, { policyAcceptedVersion: RECEIPT_NEWS_VERSION, policyAcceptedAt: 1 }));
    expect(await user.query(api.policyConsent.myStatus, {})).toEqual({
      needed: true,
      version: POLICY_CONSENT_VERSION,
      summary: POLICY_CHANGE_SUMMARIES[POLICY_CONSENT_VERSION],
    });
  });

  it("asks nothing of an account that accepted it, so no banner shows", async () => {
    const t = trackedTestContext();
    const user = await createAuthenticatedContext(t);
    await t.run((ctx) => ctx.db.patch(user.userId, { policyAcceptedVersion: POLICY_CONSENT_VERSION, policyAcceptedAt: 1 }));
    expect(await user.query(api.policyConsent.myStatus, {})).toMatchObject({ needed: false, version: POLICY_CONSENT_VERSION });
  });

  it("won't start the change email for the baseline", async () => {
    const t = trackedTestContext();
    expect(await t.mutation(internal.policyConsent.startNotices, { version: POLICY_BASELINE_VERSION })).toMatchObject({ started: false });
  });
});

describe("the key an address is stored under", () => {
  it("is the same key the site's reviews use for an address, so one person is one key", async () => {
    const { consentKey } = await import("../lib/policyConsentStore");
    const { raterKeyFor } = await import("../siteReviews");
    expect(await consentKey(" Someone@Example.com ")).toBe(await raterKeyFor("someone@example.com"));
  });
});

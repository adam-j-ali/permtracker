import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * USCIS's Torch API attestation (signed Dec 1 2026) asks the Privacy Policy to carry specific provisions before the
 * production demo. These are the ones the policy gained for it; removing one breaks the attestation, so each is held
 * here by its own words, in the section it belongs to.
 */
const flat = (s: string) => s.replace(/\s+/g, " ");
const page = flat(readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8"));
const between = (from: string, to: string) => page.slice(page.indexOf(from), page.indexOf(to, page.indexOf(from)));

const security = between('id="data-storage-security"', 'id="ai-chat-assistant"');
const retention = between('id="data-retention-deletion"', 'id="your-rights"');
const changes = between('id="changes-to-this-policy"', 'id="contact-us"');
const collected = between('id="information-we-collect"', 'id="how-we-use-your-information"');

describe("the privacy page carries the USCIS attestation's provisions", () => {
  it("finds each section", () => {
    for (const part of [security, retention, changes, collected]) expect(part.length).toBeGreaterThan(300);
  });

  it("promises an email after a confirmed breach, saying what was exposed, what was done and what to do", () => {
    expect(security).toMatch(/If a breach of our systems exposes your personal information, we&apos;ll email you/);
    expect(security).toMatch(/what was exposed, what we&apos;ve done about it and what you can do/);
  });

  it("says what happens to an account nobody signs in to", () => {
    expect(retention).toMatch(/until you delete it, even if you stop signing in/);
    expect(retention).toMatch(/an account isn&apos;t deleted for being unused/);
  });

  it("says what happens on a sale, merger or closure, and that people hear first", () => {
    expect(changes).toMatch(/is sold, merges with another company or closes, we&apos;ll email account holders and alert subscribers before any personal information moves/);
    expect(changes).toMatch(/A new owner must keep to this policy/);
    expect(changes).toMatch(/download or delete your data before the move/);
    expect(changes).toMatch(/If the service closes, we&apos;ll delete personal information within 90 days/);
  });

  it("explains the public-figures switch's benefit and risk, and its effect on a relative", () => {
    // On by default, with the way to turn it off said plainly.
    expect(collected).toMatch(/Unless you switch off ..?Count my cases in the public figures..? in Settings/);
    expect(collected).toMatch(/the switch starts on\. If your account is older, we ask you once/);
    expect(collected).toMatch(/Counting your cases makes the figures better for everyone waiting on the same step/);
    expect(collected).toMatch(/The risk is small/);
    expect(collected).toMatch(/A family-based timeline can hold a relative&apos;s dates/);
  });

  it("still asks for active consent before a change applies to information already given", () => {
    expect(changes).toMatch(/it will not apply to that information until you actively agree to it/);
  });
});

describe("the privacy page's third-party promise", () => {
  const services = between('id="thirdparty-services"', 'id="data-retention-deletion"');
  const chat = between('id="ai-chat-assistant"', 'id="product-analytics"');

  it("binds the providers to the policy and allows no other use without active consent", () => {
    expect(services).toMatch(/under contracts that require it to protect your information consistently with this policy/);
    expect(services).toMatch(/No one else may use or disclose your information, de-identified or anonymized copies included, without your active consent/);
  });

  it("says the chat asks first, which the chat's consent card and route make true", () => {
    expect(services).toMatch(/the chat asks you to agree to that before your first message/);
    expect(chat).toMatch(/The chat asks you to agree to this before your first message, and sends nothing to a provider until you do/);
  });
});

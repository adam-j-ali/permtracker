/**
 * Our own plain-words article on a rule sits on its card in /policy-changes: the article's address names the rule
 * ("...-rin-1205-ac29"), so the link comes from the articles themselves and no list is kept by hand.
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { RuleCard } from "@/components/policy/RulePipeline";
import { ruleExplainers } from "@/lib/policy/ruleExplainers";

describe("ruleExplainers", () => {
  it("finds the proposed PERM rule's explainer by its RIN", () => {
    expect(ruleExplainers().get("1205-AC29")).toBe("/blog/proposed-perm-rule-rin-1205-ac29");
  });

  it("puts the explainer first on the rule's card, on our own site", () => {
    const rule = { rin: "1205-AC29", title: "PERM", agency: "DOL" } as unknown as Parameters<typeof RuleCard>[0]["rule"];
    render(<RuleCard rule={rule} today="2026-12-01" explainer="/blog/proposed-perm-rule-rin-1205-ac29" />);
    const link = screen.getByRole("link", { name: "What it would change, in plain words" });
    expect(link.getAttribute("href")).toBe("/blog/proposed-perm-rule-rin-1205-ac29");
    expect(link.getAttribute("target")).toBeNull();
  });

  it("draws no explainer link on a card that has none", () => {
    const rule = { rin: "1615-AC99", title: "Other", agency: "DHS" } as unknown as Parameters<typeof RuleCard>[0]["rule"];
    render(<RuleCard rule={rule} today="2026-12-01" />);
    expect(screen.queryByRole("link", { name: "What it would change, in plain words" })).toBeNull();
  });
});

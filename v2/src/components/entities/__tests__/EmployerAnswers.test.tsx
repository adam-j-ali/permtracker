import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import { EmployerAnswers } from "../EmployerAnswers";
import { employerAnswers, type EmployerAnswerFacts } from "@/lib/employerAnswers";
import { getFAQPageSchema } from "@/lib/structuredData";

const FACTS: EmployerAnswerFacts = {
  name: "Example Corp",
  perm: { decided: 120, recent12m: 40, ratePct: 97.5 },
  permWage: { median: 140000, n: 110, sinceFy: 2024 },
  lca: { filed: 900, fromFy: 2008, median: 150000, wageN: 600, medianFromFy: 2020 },
  uscis: { fy: 2025, approved: 70, partial: false },
  currentFy: 2026,
  wait: { medianDays: 470, decided: 118, recent: { n: 9, p50: 500 }, field: { p50: 495, windowDays: 90 }, onHold: null },
};
const LINKS = {
  "green-card": { href: "#programs", text: "Its filings in every program" },
  wait: { href: "#wait", text: "More on how long it takes" },
  pay: { href: "#work", text: "The jobs it files for" },
  h1b: { href: "#programs", text: "Its H-1B record" },
};

describe("EmployerAnswers", () => {
  it("shows each question as a heading under one named section, its answer, and a link to the detail", () => {
    const answers = employerAnswers(FACTS);
    render(<EmployerAnswers name="Example Corp" answers={answers} links={LINKS} />);
    expect(screen.getByRole("region", { name: "Short answers about Example Corp" })).toBeInTheDocument();
    const questions = screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(questions).toEqual(answers.map((a) => a.question));
    // Program names sit in KeepWhole spans, so the answer is read off each paragraph whole.
    const shown = [...document.querySelectorAll("p")].map((p) => p.textContent);
    expect(shown).toEqual(answers.map((a) => a.answer));
    expect(screen.getByRole("link", { name: "More on how long it takes" })).toHaveAttribute("href", "#wait");
    expect(screen.getAllByRole("link", { name: "Its H-1B record" })[0]).toHaveAttribute("href", "#programs");
  });

  it("keeps words apart and gives every link the 44px floor", () => {
    const { container } = render(<EmployerAnswers name="Example Corp" answers={employerAnswers(FACTS)} links={LINKS} />);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\?[A-Z]/);
    expect(text).not.toMatch(/\.[A-Z]/);
    for (const a of container.querySelectorAll("a")) expect(a.className).toContain("min-h-11");
  });

  it("draws nothing when there's nothing to answer", () => {
    const { container } = render(<EmployerAnswers name="Example Corp" answers={[]} links={LINKS} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("carries the same words in the FAQPage node as on the page", () => {
    const answers = employerAnswers(FACTS);
    const node = getFAQPageSchema(answers);
    expect(node["@type"]).toBe("FAQPage");
    expect(node.mainEntity.map((q) => [q.name, q.acceptedAnswer.text])).toEqual(answers.map((a) => [a.question, a.answer]));
  });
});

describe("the employer page's short answers", () => {
  const PAGE = readFileSync(join(process.cwd(), "src/app/(site)/(public)/perm-employers/[slug]/page.tsx"), "utf8");
  const published = PAGE.slice(PAGE.indexOf("const row = found.subject;\n  // Every read below keys on the SURVIVING slug"));

  it("sit after the case box and the three figures, before the chapters", () => {
    const at = (m: string) => {
      const i = published.indexOf(m);
      expect(i, m).toBeGreaterThan(-1);
      return i;
    };
    expect(at("<CaseNextStep")).toBeLessThan(at("<EntityStatCards"));
    expect(at("<EntityStatCards")).toBeLessThan(at("<EmployerAnswers"));
    expect(at("<EmployerAnswers")).toBeLessThan(at("<ChapterNav"));
  });

  it("are on the page for an employer with no PERM record too, after its figures and before its ledger", () => {
    const other = PAGE.slice(PAGE.indexOf("async function OtherEmployerPage"), PAGE.indexOf("export async function generateStaticParams"));
    expect(other).toContain("getFAQPageSchema(answers)");
    expect(other).toMatch(/answers=\{<EmployerAnswers name=\{record\.name\} answers=\{answers\}/);
    const view = readFileSync(join(process.cwd(), "src/components/entities/OtherEmployer.tsx"), "utf8");
    const body = view.slice(view.indexOf("return ("));
    expect(body.indexOf("{answers}")).toBeGreaterThan(body.indexOf("{stats.map("));
    expect(body.indexOf("{answers}")).toBeLessThan(body.indexOf("{ledger}"));
  });

  it("put the shown answers in the page's FAQPage node, and read no figure of their own", () => {
    expect(published).toContain("getFAQPageSchema(answers)");
    expect(published).toMatch(/<EmployerAnswers name=\{row\.name\} answers=\{answers\}/);
    const build = published.slice(published.indexOf("const answers = employerAnswers("), published.indexOf("const answerLinks"));
    expect(build).not.toMatch(/await|\(canonicalSlug\)/);
  });
});

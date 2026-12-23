import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { caseCards } from "@/lib/myCase/caseCards";

import { ShareMyCases } from "../ShareMyCases";

// The picture itself needs a canvas; its description is the same words the copy button takes.
vi.mock("@/components/tools/SharePicture", () => ({ SharePicture: ({ alt }: { alt: string }) => <p data-testid="picture">{alt}</p> }));

const TODAY = "2026-12-22";
const ASYLUM = { _id: "a", caseBasis: "asylum", i589FilingDate: "2026-07-28" };
const JOB = { _id: "b", i485FilingDate: "2026-08-12" };
const picture = () => screen.getByTestId("picture").textContent ?? "";

describe("what a shared picture of someone's cases holds", () => {
  it("leaves an asylum case off beside others until the person puts it on", async () => {
    render(<ShareMyCases cards={caseCards([ASYLUM, JOB], TODAY)} today={TODAY} />);
    expect(picture()).toContain("I-485");
    expect(picture()).not.toMatch(/I-589|asylum/i);
    await userEvent.click(screen.getByRole("switch", { name: "Asylum, TPS and DACA cases" }));
    expect(picture()).toContain("I-589");
  });

  it("draws it when it's the only case they have, their family's aside", () => {
    render(<ShareMyCases cards={caseCards([ASYLUM, { ...JOB, householdRole: "spouse" }], TODAY)} today={TODAY} />);
    expect(picture()).toContain("I-589");
    expect(screen.queryByRole("switch", { name: "Asylum, TPS and DACA cases" })).toBeNull();
  });
});

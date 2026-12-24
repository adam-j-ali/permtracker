/**
 * The case form's consular steps: the National Visa Center's, the interview letter and a 221(g) after the interview,
 * each typed by the person. The consulate, the visa and the entry show only once the Privacy Policy names them
 * (CONSULAR_DETAILS_OPEN); the consulate is picked from the posts the site's /consular-posts pages list.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CaseFormData } from "@/lib/forms/case-form-schema";

const flag = vi.hoisted(() => ({ open: false }));
vi.mock("@/lib/perm", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/perm")>();
  return {
    ...real,
    get CONSULAR_DETAILS_OPEN() {
      return flag.open;
    },
  };
});

import { GreenCardSection } from "../GreenCardSection";

const onChange = vi.fn();
const onDateChange = vi.fn();
const renderSection = (values: Partial<CaseFormData>) =>
  render(<GreenCardSection values={values} onChange={onChange} onDateChange={onDateChange} />);

const POSTS = [
  { label: "Mumbai: immigrant visas", href: "/consular-posts/mumbai", slug: "mumbai", name: "Mumbai", keywords: "" },
  { label: "Ciudad Juarez: immigrant visas", href: "/consular-posts/ciudad-juarez", slug: "ciudad-juarez", name: "Ciudad Juarez", keywords: "" },
];

beforeEach(() => {
  onChange.mockReset();
  onDateChange.mockReset();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(POSTS), { status: 200 })));
});
afterEach(() => {
  flag.open = false;
  vi.unstubAllGlobals();
});

describe("GreenCardSection: the consular path, finished", () => {
  it("takes the NVC case number as it's pasted and keeps it tidy", () => {
    renderSection({ greenCardPath: "consular" });
    fireEvent.change(screen.getByLabelText("NVC case number"), { target: { value: "mba 2026-123456" } });
    expect(onChange).toHaveBeenCalledWith("nvcCaseNumber", "MBA2026123456");
    fireEvent.change(screen.getByLabelText("NVC case number"), { target: { value: " " } });
  });

  it("asks each of the National Visa Center's steps and the interview's, in State's order", () => {
    renderSection({ greenCardPath: "consular" });
    const labels = [
      "National Visa Center case created",
      "NVC welcome letter",
      "NVC fees paid",
      "DS-260 submitted",
      "Documentarily complete (DQ)",
      "Interview letter",
      "Consular interview",
      "221(g) administrative processing began",
    ];
    const boxes = labels.map((l) => screen.getByLabelText(l));
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i - 1]!.compareDocumentPosition(boxes[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, labels[i]).toBeTruthy();
    }
  });

  it("asks for no consulate, visa or entry while the Privacy Policy doesn't name them", () => {
    renderSection({ greenCardPath: "consular" });
    expect(screen.queryByLabelText("Post (US embassy or consulate)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Immigrant visa issued")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Entered the US")).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("records a typed step", () => {
    renderSection({ greenCardPath: "consular" });
    fireEvent.change(screen.getByLabelText("Documentarily complete (DQ)"), { target: { value: "2025-01-15" } });
    expect(onChange).toHaveBeenCalledWith("nvcDocumentarilyCompleteDate", "2025-01-15");
  });

  it("once the switch is on, picks the consulate from the site's posts, and asks the visa and the entry", async () => {
    flag.open = true;
    renderSection({ greenCardPath: "consular" });
    const post = (await screen.findByLabelText("Post (US embassy or consulate)")) as HTMLSelectElement;
    await waitFor(() => expect(post.querySelectorAll("option").length).toBe(3));
    expect(String(vi.mocked(fetch).mock.calls[0]![0])).toBe("/consulates.json");
    fireEvent.change(post, { target: { value: "ciudad-juarez" } });
    expect(onChange).toHaveBeenCalledWith("consularPost", "ciudad-juarez");
    expect(screen.getByLabelText("Immigrant visa issued")).toBeInTheDocument();
    expect(screen.getByLabelText("Entered the US")).toBeInTheDocument();
  });
});

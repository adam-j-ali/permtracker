import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The bulletin's email alert watches the line the reader picked at the top of the page. It once opened on EB-2 India
 * whatever they had picked, so pressing "Email me when the cutoff moves" signed them up for a line that isn't theirs.
 */
vi.mock("@/lib/convexSite", () => ({ convexSiteUrl: (path: string) => `https://example.convex.site${path}` }));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const { PickCutoff } = await import("../PickCutoff");
const { PickedLineProvider } = await import("../PickedLine");
const { PickedLineAlertForm } = await import("@/components/tools/BulletinAlertForm");

const row = (category: string, country: "worldwide" | "india" | "china") => ({
  category,
  country,
  finalAction: "Jan 1, 2020",
  datesForFiling: "Feb 1, 2020",
  trend: null,
  held: true,
});
const ROWS = ["EB2", "EB3"].flatMap((c) => (["worldwide", "india", "china"] as const).map((k) => row(c, k)));

function draw() {
  render(
    <PickedLineProvider>
      <PickCutoff rows={ROWS} month="January 2027" />
      <section aria-label="alert">
        <PickedLineAlertForm source="test" />
      </section>
    </PickedLineProvider>,
  );
  return within(screen.getByRole("region", { name: "alert" }));
}

afterEach(() => vi.unstubAllGlobals());

describe("the bulletin alert under a picked line", () => {
  it("opens on the line the answer shows before anything is picked", () => {
    const form = draw();
    expect(form.getByLabelText("Category")).toHaveValue("EB2");
    expect(form.getByLabelText("Country of birth")).toHaveValue("worldwide");
  });

  it("signs the reader up for the line they picked", async () => {
    const sent = vi.fn(async () => new Response(JSON.stringify({ ok: true, message: "Check your email." }), { status: 200 }));
    vi.stubGlobal("fetch", sent);
    const form = draw();
    fireEvent.change(form.getByLabelText("Email"), { target: { value: "reader@example.com" } });
    fireEvent.change(screen.getByLabelText("Your category"), { target: { value: "EB3" } });
    fireEvent.change(screen.getByLabelText("Your country of birth"), { target: { value: "china" } });
    expect(form.getByLabelText("Email")).toHaveValue("reader@example.com");
    fireEvent.submit(form.getByLabelText("Email").closest("form")!);
    await waitFor(() => expect(sent).toHaveBeenCalled());
    const [, init] = sent.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ email: "reader@example.com", category: "EB3", country: "china" });
  });

  it("still lets the form's own boxes pick another line", () => {
    const form = draw();
    fireEvent.change(form.getByLabelText("Category"), { target: { value: "F2A" } });
    expect(form.getByLabelText("Category")).toHaveValue("F2A");
    expect(screen.getByLabelText("Your category")).toHaveValue("EB2");
  });
});

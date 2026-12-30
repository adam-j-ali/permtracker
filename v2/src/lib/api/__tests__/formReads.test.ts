import { describe, expect, it } from "vitest";

import { QUESTIONS, RESULTS, attorneyNote } from "@/lib/formChooser";

import { readUscisForm } from "../formReads";

describe("which form, one step at a time", () => {
  it("gives every step the page's own question or result, deadlines and warnings included", async () => {
    for (const q of QUESTIONS) {
      const r = await readUscisForm(q.id);
      expect(r).toMatchObject({ ok: true, data: { question: q.ask, result: null, options: q.options.map((o) => ({ label: o.label, step: o.to })) } });
    }
    for (const x of RESULTS) {
      const r = await readUscisForm(x.id);
      expect(r).toMatchObject({
        ok: true,
        data: { question: null, options: [], result: { title: x.title, warning: x.warning ?? null, attorney: x.attorney ? attorneyNote(x.attorney) : null } },
      });
    }
  });

  it("starts at the first question and refuses a step that isn't one", async () => {
    expect(await readUscisForm("")).toMatchObject({ ok: true, data: { step: "goal" } });
    expect(await readUscisForm("constructor")).toMatchObject({ ok: false, status: 400 });
  });
});

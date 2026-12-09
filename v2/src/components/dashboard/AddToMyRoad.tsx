"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { PathIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { FORM_WORDS, ROAD_FORMS, type RoadForm } from "@convex/lib/roadNumbers";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { formText } from "@/lib/forms/formText";
import { cn } from "@/lib/utils";
import { WIDGET_CONTAINER_CLASSES } from "./widget-primitives";

const INPUT =
  "h-12 w-full min-w-0 border border-input bg-card px-3 font-mono text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/**
 * One box for any number from a person's own case (convex/myRoad.ts): a PERM case, a wage request or a USCIS receipt
 * lands on its step of their road, its dates fill from DOL, our checks and their USCIS account, and its alert starts.
 * A receipt doesn't say its form, so the box asks once, with the five forms of the road.
 */
export function AddToMyRoad({ className }: { className?: string }): ReactNode {
  const add = useMutation(api.myRoad.add);
  const inputId = useId();
  const statusId = useId();
  const [number, setNumber] = useState("");
  const [askForm, setAskForm] = useState(false);
  const [form, setForm] = useState<RoadForm | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const value = formText(e.currentTarget, "number", number).trim();
    if (!value) return;
    setBusy(true);
    try {
      const r = await add({ number: value, ...(form ? { form } : {}) });
      if (r.needs === "form") {
        setAskForm(true);
        setSaid({ ok: false, text: "Which form is this receipt for? It's printed on the notice, next to the receipt number." });
        return;
      }
      setSaid({ ok: r.ok, text: r.message });
      if (r.ok) {
        setNumber("");
        setAskForm(false);
        setForm(null);
      }
    } catch {
      setSaid({ ok: false, text: "That couldn't be added just now. Try again in a minute." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="add-receipt"
      data-tour="add-receipt"
      aria-labelledby="add-to-road-title"
      className={cn(WIDGET_CONTAINER_CLASSES, "scroll-mt-24", className)}
    >
      <div className="flex items-start gap-3 px-5 pt-5">
        <PathIcon className="mt-0.5 size-6 shrink-0 text-primary-text" weight="bold" aria-hidden="true" />{" "}
        <div>
          <h2 id="add-to-road-title" className="font-heading text-lg font-bold leading-tight">
            Add a number to your road
          </h2>{" "}
          <p className="mt-1 text-sm text-muted-foreground">
            <KeepWhole>
              {"Any number from your own case: your PERM case (G-100-…), your wage request (P-100-…) or a USCIS " +
                "receipt (three letters and ten digits, on your I-797 notice). It goes on its step, its dates fill in " +
                "on their own, and you get an email when it moves."}
            </KeepWhole>
          </p>
        </div>
      </div>{" "}
      <form onSubmit={submit} className="px-5 pb-5" aria-label="Add a number to your road">
        <label htmlFor={inputId} className="mt-4 block text-sm font-semibold text-foreground">
          Case or receipt number
        </label>{" "}
        <div className="mt-1 flex flex-col gap-2 sm:flex-row">
          <input
            id={inputId}
            name="number"
            required
            value={number}
            onChange={(e) => {
              setNumber(e.target.value);
              if (askForm) setAskForm(false);
              setForm(null);
            }}
            placeholder="G-100-… or IOE…"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby={statusId}
            className={cn(INPUT, "sm:flex-1")}
          />{" "}
          <Button type="submit" size="lg" loading={busy} className="sm:w-auto" disabled={askForm && !form}>
            Add to my road
          </Button>
        </div>{" "}
        {askForm ? (
          <fieldset className="mt-3">
            <legend className="text-sm font-semibold text-foreground">Which form is it for?</legend>{" "}
            <div className="mt-2 flex flex-wrap gap-2">
              {ROAD_FORMS.map((f) => (
                <label
                  key={f}
                  className={cn(
                    "inline-flex min-h-11 cursor-pointer items-center gap-2 border-2 border-border px-3 text-sm font-semibold",
                    form === f ? "bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  <input type="radio" name="road-form" value={f} checked={form === f} onChange={() => setForm(f)} className="size-4 accent-[var(--primary)]" />{" "}
                  <KeepWhole>{FORM_WORDS[f]}</KeepWhole>
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}{" "}
        <p id={statusId} role="status" className={cn("mt-2 text-sm", said ? (said.ok ? "font-semibold text-foreground" : "font-semibold text-data-warn-ink") : "sr-only")}>
          {said?.text ?? ""}
        </p>
      </form>
    </section>
  );
}

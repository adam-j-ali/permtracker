"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon, XIcon } from "@phosphor-icons/react";

import { EmployerPicker, type PickedEmployer } from "@/components/entities/EmployerPicker";
import { useClearanceFor } from "@/hooks/useClearanceFor";
import { buttonVariants } from "@/components/ui/button";
import { COMPARE_MAX, compareHref } from "@/lib/employerCompare";
import { pushWithProgress } from "@/lib/navigationProgress";

/**
 * Up to four employer pickers and a Compare button: two to start, and a button that adds a third and a fourth. Each box
 * searches the entity index by name (the same route the employer list uses) and a chosen row becomes a slug in the
 * address (src/lib/employerCompare.ts), so a comparison is a link that can be sent.
 */

const ORDINALS = ["First", "Second", "Third", "Fourth"] as const;

interface Slot {
  /** Stable across removals, so a box keeps its own typing when one above it goes. */
  id: number;
  picked: PickedEmployer | null;
}

export function EmployerComparePicker({ picked }: { picked: readonly PickedEmployer[] }) {
  const router = useRouter();
  // The pickers ask the employer search, which sits behind Cloudflare's browser check.
  useClearanceFor("/api/perm-entities/employer");
  const [slots, setSlots] = useState<Slot[]>(() => {
    const start: Slot[] = picked.slice(0, COMPARE_MAX).map((p, i) => ({ id: i, picked: p }));
    while (start.length < 2) start.push({ id: start.length, picked: null });
    return start;
  });
  const [nextId, setNextId] = useState<number>(COMPARE_MAX);
  const slugs = [...new Set(slots.flatMap((s) => (s.picked ? [s.picked.slug] : [])))];
  const ready = slugs.length >= 2;

  const choose = (id: number, p: PickedEmployer | null) => setSlots((all) => all.map((s) => (s.id === id ? { ...s, picked: p } : s)));
  const add = () => {
    setSlots((all) => (all.length < COMPARE_MAX ? [...all, { id: nextId, picked: null }] : all));
    setNextId((n) => n + 1);
  };
  const remove = (id: number) => setSlots((all) => (all.length > 2 ? all.filter((s) => s.id !== id) : all));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        pushWithProgress(router, compareHref(slugs));
      }}
      className="grid grid-cols-1 gap-5 object p-5 [&>*]:min-w-0 sm:grid-cols-2 sm:p-6"
    >
      {slots.map((s, i) => (
        <div key={s.id} className="min-w-0">
          <EmployerPicker label={`${ORDINALS[i]} employer`} initial={s.picked} onChoose={(p) => choose(s.id, p)} />{" "}
          {i >= 2 ? (
            <button
              type="button"
              onClick={() => remove(s.id)}
              className="mt-1 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4"
            >
              <XIcon aria-hidden="true" weight="bold" className="size-4" />
              {`Remove the ${ORDINALS[i]!.toLowerCase()} employer`}
            </button>
          ) : null}
        </div>
      ))}{" "}
      <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
        <button type="submit" disabled={!ready} className={buttonVariants({ variant: "default", size: "lg" })}>
          Compare
        </button>{" "}
        {slots.length < COMPARE_MAX ? (
          <button type="button" onClick={add} className={buttonVariants({ variant: "outline", size: "lg" })}>
            <PlusIcon aria-hidden="true" weight="bold" className="size-4" />
            {`Add a ${ORDINALS[slots.length]!.toLowerCase()} employer`}
          </button>
        ) : null}
      </div>
    </form>
  );
}

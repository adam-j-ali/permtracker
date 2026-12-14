"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { EmployerPicker, type PickedEmployer } from "@/components/entities/EmployerPicker";
import { useClearanceFor } from "@/hooks/useClearanceFor";
import { buttonVariants } from "@/components/ui/button";
import { pushWithProgress } from "@/lib/navigationProgress";

/**
 * Two employer pickers and a Compare button. Each box searches the entity
 * index by name (the same route the employer list uses) and a chosen row
 * becomes a slug in the URL, so a comparison is a link that can be sent.
 */

export function EmployerComparePicker({ a, b }: { a: PickedEmployer | null; b: PickedEmployer | null }) {
  const router = useRouter();
  // The pickers ask the employer search, which sits behind Cloudflare's browser check.
  useClearanceFor("/api/perm-entities/employer");
  const [left, setLeft] = useState<PickedEmployer | null>(a);
  const [right, setRight] = useState<PickedEmployer | null>(b);
  const ready = Boolean(left && right && left.slug !== right.slug);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || !left || !right) return;
        pushWithProgress(router, `/perm-employers/compare?a=${encodeURIComponent(left.slug)}&b=${encodeURIComponent(right.slug)}`);
      }}
      className="grid grid-cols-1 gap-5 object p-5 [&>*]:min-w-0 sm:grid-cols-2 sm:p-6"
    >
      <EmployerPicker label="First employer" initial={a} onChoose={setLeft} />{" "}
      <EmployerPicker label="Second employer" initial={b} onChoose={setRight} />{" "}
      <div className="sm:col-span-2">
        <button
          type="submit"
          disabled={!ready}
          className={buttonVariants({ variant: "default", size: "lg" })}
        >
          Compare
        </button>
      </div>
    </form>
  );
}

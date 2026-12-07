"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { blockFromInput } from "@/lib/uscisSample";
import { pushWithProgress } from "@/lib/navigationProgress";
import { SubmitSpinner } from "@/components/ui/submit-spinner";

/**
 * A receipt number or block name in, that block's page out, online and paper numbers alike (Nov 29 2026); anything else
 * gets a plain line saying so, and the lookup page for its own status.
 */
export function BlockSearch({ defaultValue = "" }: { defaultValue?: string }) {
  const router = useRouter();
  const id = useId();
  const [value, setValue] = useState(defaultValue);
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="group/form grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end [&>*]:min-w-0"
      onSubmit={(e) => {
        e.preventDefault();
        const block = blockFromInput(value);
        if (!block) {
          setProblem(
            "That isn't a receipt number or a block. Type a whole receipt number, like EAC3512345678, or a block, like IOE09366.",
          );
          return;
        }
        setProblem(null);
        pushWithProgress(router, `/uscis-receipt-blocks/${block}`);
      }}
    >
      <div>
        <label htmlFor={id} className="text-base font-bold">
          Your receipt number or block
        </label>{" "}
        <Input
          id={id}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder="IOE09366"
          autoComplete="off"
          spellCheck={false}
          className="mt-2 font-mono text-base"
          aria-describedby={problem ? `${id}-problem` : undefined}
        />
      </div>{" "}
      <Button type="submit" className="min-h-11 gap-2">
        <SubmitSpinner />{" "}
        <span>Show the block</span>
      </Button>{" "}
      {problem ? (
        <p id={`${id}-problem`} role="status" className="text-base text-data-warn-ink sm:col-span-2">
          {problem}
        </p>
      ) : null}
    </form>
  );
}

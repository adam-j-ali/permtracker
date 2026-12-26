"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery_experimental as useQueryState } from "convex/react";

import { api } from "@convex/_generated/api";
import { newCodeKey } from "@convex/lib/codeTag";
import { Button } from "@/components/ui/button";

/**
 * Whether the address refused the code this page is waiting for. The page's own key asks (convex/lib/codeTag.ts), so it
 * hears about its own code and no other. `toEmailBox` is called on the way back, and puts the cursor in the email box
 * once the first step is on the page again.
 */
export function useRefusedCode(onCodeStep: boolean) {
  const [key, setKey] = useState<string | null>(null);
  // A server that doesn't have this yet answers an error, and the page says nothing.
  const read = useQueryState({ query: api.refusedCodes.refused, args: key && onCodeStep ? { key } : "skip" });
  const returning = useRef(false);
  useEffect(() => {
    if (onCodeStep || !returning.current) return;
    returning.current = false;
    document.getElementById("email")?.focus();
  }, [onCodeStep]);
  return {
    refused: read.status === "success" && read.data,
    /** The key for the code about to be asked for. */
    newKey: () => {
      const next = newCodeKey();
      setKey(next);
      return next;
    },
    toEmailBox: () => {
      returning.current = true;
    },
  };
}

/**
 * Said in place of "we've sent a code to", with the way back. The code box stays: an address that passes its mail on to
 * two others can be refused by one and reach the other.
 */
export function RefusedCode({ address, onChangeAddress }: { address: string; onChangeAddress: () => void }) {
  return (
    <div className="space-y-4 border-2 border-data-bad/50 bg-data-bad/10 p-4">
      <p role="alert" className="text-base leading-relaxed text-foreground">
        We couldn&apos;t deliver the code to{" "}
        <span className="font-semibold break-words">{address}</span>. Check the spelling, or use another address.
      </p>{" "}
      <Button type="button" className="w-full" onClick={onChangeAddress}>
        Change the address
      </Button>
    </div>
  );
}

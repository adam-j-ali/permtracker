"use client";

import { createContext, use, useContext, useEffect, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { getFunctionName, type FunctionArgs, type FunctionReference, type FunctionReturnType } from "convex/server";

import { api } from "@convex/_generated/api";
import { firstReadKey, firstValue, spendFirstRead, type FirstReads } from "@/lib/firstReadKey";
import { useAuthContextOptional } from "@/lib/contexts/AuthContext";

const Context = createContext<FirstReads | null>(null);

/** Hands the server's first reads (lib/firstReads.ts) to the page under it. The Suspense above shows the skeleton meanwhile. */
export function FirstReadsProvider({ reads, children }: { reads: PromiseLike<FirstReads | null>; children: ReactNode }) {
  return <Context.Provider value={use(reads)}>{children}</Context.Provider>;
}

/** `useQuery`, answering with the server's first read until the live one arrives. "skip" answers nothing. */
export function useFirstQuery<Query extends FunctionReference<"query">>(
  query: Query,
  args?: FunctionArgs<Query> | "skip",
): FunctionReturnType<Query> | undefined {
  const reads = useContext(Context);
  const signingOut = useAuthContextOptional()?.isSigningOut === true;
  const live = useQuery(query, args as never);
  const me = useQuery(api.users.currentUser, reads ? {} : "skip");
  const name = firstReadKey(getFunctionName(query), args === "skip" ? undefined : args);
  const answered = live !== undefined;
  useEffect(() => {
    if (!reads) return;
    if (signingOut) spendFirstRead(reads);
    else if (answered) spendFirstRead(reads, name);
  }, [reads, name, answered, signingOut]);
  if (answered || args === "skip" || signingOut) return live;
  return firstValue(reads, name, me === undefined ? undefined : (me?._id ?? null)) as FunctionReturnType<Query> | undefined;
}

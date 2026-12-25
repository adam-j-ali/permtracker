"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import type { CountryKey } from "@/lib/perm";

/** The category and country of birth picked on the visa bulletin page, shared by the answer card and the chart. */
interface PickedLine {
  category: string;
  country: CountryKey;
  setCategory: (c: string) => void;
  setCountry: (c: CountryKey) => void;
}

const Picked = createContext<PickedLine | null>(null);

function useOwnPick(): PickedLine {
  const [category, setCategory] = useState("EB2");
  const [country, setCountry] = useState<CountryKey>("worldwide");
  return useMemo(() => ({ category, country, setCategory, setCountry }), [category, country]);
}

export function PickedLineProvider({ children }: { children: ReactNode }) {
  return <Picked.Provider value={useOwnPick()}>{children}</Picked.Provider>;
}

/** The shared pick, or the caller's own where nothing shares it. */
export function usePickedLine(): PickedLine {
  const own = useOwnPick();
  return useContext(Picked) ?? own;
}

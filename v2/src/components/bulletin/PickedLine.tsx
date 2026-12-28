"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

import type { CountryKey } from "@/lib/perm";

/** A bulletin line somebody picked: a category, a country of birth, and their priority date where the page asks it. */
export interface BulletinLine {
  category: string;
  country: CountryKey;
  /** YYYY-MM-DD, or "" before the reader gives one. */
  priorityDate: string;
}

/** The line picked on a bulletin page, shared by its answer, its chart and its email alert. */
interface PickedLine extends BulletinLine {
  setCategory: (c: string) => void;
  setCountry: (c: CountryKey) => void;
  setPriorityDate: (d: string) => void;
}

const DEFAULT: Pick<BulletinLine, "category" | "country"> = { category: "EB2", country: "worldwide" };

const Picked = createContext<PickedLine | null>(null);

function useOwnPick(initial = DEFAULT): PickedLine {
  const [category, setCategory] = useState(initial.category);
  const [country, setCountry] = useState<CountryKey>(initial.country);
  const [priorityDate, setPriorityDate] = useState("");
  return useMemo(
    () => ({ category, country, priorityDate, setCategory, setCountry, setPriorityDate }),
    [category, country, priorityDate],
  );
}

export function PickedLineProvider({ initial, children }: { initial?: typeof DEFAULT; children: ReactNode }) {
  return <Picked.Provider value={useOwnPick(initial)}>{children}</Picked.Provider>;
}

/** The shared pick, or the caller's own (opening on `initial`) where nothing shares it. */
export function usePickedLine(initial?: typeof DEFAULT): PickedLine {
  const own = useOwnPick(initial);
  return useContext(Picked) ?? own;
}

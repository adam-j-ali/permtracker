"use client";

import { useEffect, useState } from "react";

import type { Side } from "@/lib/audience";

/**
 * The side a person picked on the sign-up page ("waiting on my own green card" or "managing cases"), carried to setup
 * so it never asks again. Kept in this browser only, until setup saves the role; a blocked or cleared store just means
 * setup asks, as it did before sign-up asked.
 */
const KEY = "pt-signup-side";

const EVENT = "pt-signup-side";

export function saveSignupSide(side: Side): void {
  try {
    window.localStorage.setItem(KEY, side);
  } catch {
    /* a private window: setup asks instead */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: side }));
}

/** A side named in the address (`/signup?side=waiting`), from a page written for one side; null for anything else. */
export function sideFromAddress(search: string): Side | null {
  const params = new URLSearchParams(search);
  const side = params.get("side");
  if (side === "waiting" || side === "managing") return side;
  // Public links can describe personal intent in older terms. This only preselects the editable choice.
  if (side === "beneficiary" || params.get("role") === "beneficiary" || params.get("type") === "immigrant") {
    return "waiting";
  }
  return null;
}

/** The side to start sign-up on: one the address names (kept, so setup reads it too), else the one this browser kept. */
export function readSignupSide(search: string = typeof window === "undefined" ? "" : window.location.search): Side | null {
  const named = sideFromAddress(search);
  if (named) {
    saveSignupSide(named);
    return named;
  }
  try {
    const v = window.localStorage.getItem(KEY);
    return v === "waiting" || v === "managing" ? v : null;
  } catch {
    return null;
  }
}

export function clearSignupSide(): void {
  try {
    window.localStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
}

/** The side picked on this page, for the parts beside the question that follow it (the sign-up page's picture). */
export function useSignupSide(): Side | null {
  const [side, setSide] = useState<Side | null>(null);
  useEffect(() => {
    setSide(readSignupSide());
    const on = (e: Event) => {
      const d = (e as CustomEvent<unknown>).detail;
      setSide(d === "waiting" || d === "managing" ? d : null);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  return side;
}

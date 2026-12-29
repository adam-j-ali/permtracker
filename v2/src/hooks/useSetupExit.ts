"use client";

import { usePathname } from "next/navigation";

/**
 * The words on setup's last button, which closes setup where the person is: the home by name on the home, and "Skip the
 * tour" on any other page they signed up to reach (src/lib/auth/returnTo.ts).
 */
export function useSetupExit(home: string): string {
  return usePathname() === "/dashboard" ? home : "Skip the tour";
}

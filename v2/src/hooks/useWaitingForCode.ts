"use client";

import { useAuthToken } from "@convex-dev/auth/react";
import { useEffect, useRef } from "react";

import type { CodeUse } from "@convex/lib/codeLink";
import { answerCodeTab, type WaitingTab } from "@/lib/auth/codeTabs";
import { maySendOn, sendOn } from "@/lib/auth/sendOn";
import { sessionOf } from "@/lib/auth/signedOut";

/**
 * A code step that a second tab may finish (the button in the code's email). While `waiting`, this tab tells the second
 * one what it knows, and once that one has signed this browser in, this one goes on too.
 */
export function useWaitingForCode(waiting: boolean, use: CodeUse, tell: () => WaitingTab): void {
  const telling = useRef(tell);
  useEffect(() => {
    telling.current = tell;
  });
  const asked = useRef(false);
  useEffect(() => {
    if (!waiting) return;
    return answerCodeTab(
      use,
      () => telling.current(),
      () => {
        asked.current = true;
      },
    );
  }, [waiting, use]);

  const token = useAuthToken();
  useEffect(() => {
    if (waiting && asked.current && token && maySendOn(sessionOf(token))) sendOn(telling.current().onward);
  }, [waiting, token]);
}

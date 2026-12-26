"use client";

import { useConvexAuth, useQuery_experimental as useQueryState } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useEffect, useRef } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { api } from "@convex/_generated/api";

/** The new session shows within a second or so. Past this the page goes on without the question. */
const WAIT_MS = 6_000;

type Kind = NonNullable<FunctionReturnType<typeof api.accountLock.stillOn>>[number];
const PLACES: Record<Kind, { name: string; tab: string }> = {
  keys: { name: "API keys", tab: "api-keys" },
  webhooks: { name: "Webhooks", tab: "api-keys" },
  calendars: { name: "Calendar addresses", tab: "calendar-sync" },
  chat: { name: "Telegram chat", tab: "notifications" },
};

/**
 * After a finished reset, which signed this browser in and every other one out. An account with something a new
 * password doesn't turn off (convex/accountLock.ts `stillOn`) is told where to look; every other one goes straight on.
 */
export function AfterReset({ onward }: { onward: () => void }) {
  const { isAuthenticated } = useConvexAuth();
  const read = useQueryState({ query: api.accountLock.stillOn, args: isAuthenticated ? {} : "skip" });
  const left = read.status === "success" ? (read.data ?? []) : [];
  const asking = read.status === "pending";
  const heading = useRef<HTMLHeadingElement>(null);
  const gone = useRef(false);
  const go = useRef(onward);
  useEffect(() => {
    go.current = onward;
  }, [onward]);

  // The form the keyboard was in has gone.
  useEffect(() => heading.current?.focus(), []);
  const next = !asking && left.length === 0;
  useEffect(() => {
    const leave = () => {
      if (gone.current) return;
      gone.current = true;
      go.current();
    };
    if (next) leave();
    if (!asking) return;
    const waited = setTimeout(leave, WAIT_MS);
    return () => clearTimeout(waited);
  }, [asking, next]);

  return (
    <Card>
      <CardHeader>
        <h1 ref={heading} tabIndex={-1} className={`${APP_PAGE_TITLE} outline-none`}>
          Your password is changed
        </h1>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-base leading-relaxed text-muted-foreground">You&apos;re signed in here, and signed out everywhere else.</p>
        {left.length > 0 && (
          <>
            <div>
              <p className="text-base leading-relaxed">A new password doesn&apos;t turn these off. Remove any you didn&apos;t add:</p>{" "}
              <ul className="mt-1">
                {left.map((kind) => (
                  <li key={kind}>
                    <Link
                      href={`/settings?tab=${PLACES[kind].tab}`}
                      className="inline-flex min-h-11 items-center font-bold underline underline-offset-4 hover:text-primary-text"
                    >
                      {PLACES[kind].name}
                    </Link>{" "}
                  </li>
                ))}
              </ul>
            </div>{" "}
            <Button type="button" className="w-full" onClick={onward}>
              Go to your account
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

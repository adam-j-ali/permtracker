"use client";

import { useConvexAuth, useQuery_experimental as useQueryState } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { api } from "@convex/_generated/api";
import { OWN_CLICK_UNREAD } from "@/components/search/useOwnNumbers";

/** The new session shows within a second or so. Past this the page says it couldn't look. */
const WAIT_MS = 6_000;

type Left = NonNullable<FunctionReturnType<typeof api.accountLock.stillOn>>;
type Kind = Left["on"][number];
const PLACES: Record<Kind, { name: string; tab: string }> = {
  keys: { name: "API keys", tab: "api-keys" },
  webhooks: { name: "Webhooks", tab: "api-keys" },
  calendars: { name: "Calendar addresses", tab: "calendar-sync" },
  googleCalendar: { name: "Google Calendar", tab: "calendar-sync" },
  chat: { name: "Telegram chat", tab: "notifications" },
  push: { name: "Browser notifications", tab: "notifications" },
  team: { name: "Colleagues on your team", tab: "team" },
};

const LINK = "inline-flex min-h-11 items-center font-bold underline underline-offset-4 hover:text-primary-text";

/**
 * After a finished reset, which signed this browser in and every other one out. An account with something a new
 * password doesn't turn off (convex/accountLock.ts `stillOn`) is told where to look, and so is one we couldn't read:
 * silence would say there's nothing. Every other one goes straight on.
 */
export function AfterReset({ onward }: { onward: () => void }) {
  const { isAuthenticated } = useConvexAuth();
  const read = useQueryState({ query: api.accountLock.stillOn, args: isAuthenticated ? {} : "skip" });
  const [late, setLate] = useState(false);
  const left = read.status === "success" ? read.data : null;
  const asking = read.status === "pending" && !late;
  const nothing = left !== null && left.on.length === 0 && left.shared.length === 0;
  const heading = useRef<HTMLHeadingElement>(null);
  const gone = useRef(false);
  const go = useRef(onward);
  useEffect(() => {
    go.current = onward;
  }, [onward]);

  // The form the keyboard was in has gone.
  useEffect(() => heading.current?.focus(), []);
  useEffect(() => {
    if (nothing && !gone.current) {
      gone.current = true;
      go.current();
    }
    if (!asking) return;
    const waited = setTimeout(() => setLate(true), WAIT_MS);
    return () => clearTimeout(waited);
  }, [asking, nothing]);

  return (
    <Card>
      <CardHeader>
        <h1 ref={heading} tabIndex={-1} className={`${APP_PAGE_TITLE} outline-none`}>
          Your password is changed
        </h1>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-base leading-relaxed text-muted-foreground">You&apos;re signed in here, and signed out everywhere else, browser notifications included.</p>
        {asking || nothing ? null : (
          <>
            {left ? <StillOn left={left} /> : <NotRead />}{" "}
            <Button type="button" className="w-full" onClick={onward}>
              Go to your account
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}

function StillOn({ left }: { left: Left }) {
  return (
    <>
      {left.on.length > 0 ? (
        <div>
          <p className="text-base leading-relaxed">A new password doesn&apos;t turn these off. Remove any you didn&apos;t add:</p>{" "}
          <ul className="mt-1">
            {left.on.map((kind) => (
              <li key={kind}>
                <IntentLink href={`/settings?tab=${PLACES[kind].tab}`} className={LINK}>
                  {PLACES[kind].name}
                </IntentLink>{" "}
              </li>
            ))}
          </ul>
        </div>
      ) : null}{" "}
      {left.shared.length > 0 ? (
        <div>
          <p className="text-base leading-relaxed">Someone else still gets these cases&apos; dates. Open one to see who, and remove anyone you didn&apos;t add:</p>{" "}
          <ul className="mt-1">
            {left.shared.map((c) => (
              <li key={c.caseId}>
                <IntentLink href={`/cases/${c.caseId}`} className={`${LINK} ${OWN_CLICK_UNREAD}`} data-private>
                  {c.title}
                </IntentLink>{" "}
              </li>
            ))}
            {left.moreShared > 0 ? (
              <li>
                <IntentLink href="/cases" className={LINK}>
                  {`${left.moreShared} more in your cases`}
                </IntentLink>
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}
    </>
  );
}

function NotRead() {
  return (
    <p className="text-base leading-relaxed">
      We couldn&apos;t check what a new password leaves on. Look over{" "}
      <Link href="/settings" className="font-bold underline underline-offset-4 hover:text-primary-text">
        your settings
      </Link>{" "}
      and the cases you share, and remove anything you didn&apos;t add.
    </p>
  );
}

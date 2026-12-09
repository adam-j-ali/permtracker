"use client";

import type { ReactNode } from "react";
import { BellRingingIcon, CheckIcon } from "@phosphor-icons/react";

import { ToneBadge } from "@/components/ui/badge";
import { useSignupSide } from "@/lib/onboarding/signupSide";
import { cn } from "@/lib/utils";
import { KeepWhole } from "@/components/ui/keep-whole";

/** The sample road, in the order the green card home draws it. */
const ROAD = [
  { label: "Wage request", state: "done" },
  { label: "PERM", state: "you" },
  { label: "I-140", state: "ahead" },
  { label: "Your date", state: "ahead" },
  { label: "Green card", state: "ahead" },
] as const;

/**
 * What the green card home shows, drawn from its own parts for the sign-up page: the road with the person's place
 * marked, the next step's estimate and where the case stands in DOL's line, a USCIS receipt with its status, and an
 * alert. A sample case, said so on the picture and in its caption.
 */
function GreenCardPreview(): ReactNode {
  return (
    <figure>
      <div className="relative pb-2 pr-2">
        <div className="object p-5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-heading text-lg font-bold">Your green card</p>{" "}
            <p className="text-sm text-muted-foreground">Sample case</p>
          </div>{" "}
          <ol aria-label="The sample road" className="mt-5 grid grid-cols-5">
            {ROAD.map((s, i) => (
              <li key={s.label} className="relative flex flex-col items-center text-center">
                {i > 0 ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      "absolute right-1/2 top-[11px] h-0.5 w-full",
                      s.state === "ahead" ? "bg-foreground/35" : "bg-foreground",
                    )}
                  />
                ) : null}{" "}
                <span
                  aria-hidden="true"
                  className={cn(
                    "relative z-[1] flex size-6 items-center justify-center border-2 border-foreground",
                    s.state === "done" && "bg-foreground text-background",
                    s.state === "you" && "bg-primary text-primary-foreground",
                    s.state === "ahead" && "bg-card",
                  )}
                >
                  {s.state === "done" ? <CheckIcon className="size-3.5" weight="bold" /> : null}
                </span>{" "}
                <span className={cn("mt-2 text-sm leading-tight", s.state === "you" ? "font-bold" : "text-muted-foreground")}>
                  {s.state === "you" ? (
                    <>
                      {s.label}
                      <span className="block font-normal text-muted-foreground">you</span>
                    </>
                  ) : (
                    s.label
                  )}
                </span>
              </li>
            ))}
          </ol>{" "}
          <div className="mt-5 border-t-2 border-border pt-4">
            <p className="text-sm text-muted-foreground">Your PERM case</p>{" "}
            <p className="mt-1 font-heading text-2xl font-bold leading-tight sm:text-3xl">Likely decided in about 4 months</p>{" "}
            <div className="mt-4" aria-hidden="true">
              <div className="flex h-4 border-2 border-foreground">
                <span className="w-[62%] bg-data-warn" />
                <span className="w-1 bg-foreground" />
                <span className="flex-1 bg-muted" />
              </div>
              <div className="relative mt-1 h-5">
                <span className="absolute left-[62%] -translate-x-1/2 font-mono text-sm font-bold">You</span>
              </div>
            </div>{" "}
            <p className="text-sm text-muted-foreground">Cases DOL decides before yours, and after</p>
          </div>
        </div>{" "}
        <div className="object relative z-[2] -mt-3 ml-8 flex flex-wrap items-center gap-x-3 gap-y-2 p-4 sm:ml-14">
          <span className="border-2 border-foreground px-1.5 font-mono text-sm font-bold"><KeepWhole>{"I-485"}</KeepWhole></span>{" "}
          <ToneBadge tone="warn">Case Was Received</ToneBadge>{" "}
          <span className="ml-auto font-mono text-sm text-muted-foreground">3 updates</span>
        </div>{" "}
        <div className="object relative z-[3] -mt-2 ml-3 mr-6 flex items-start gap-3 p-4 sm:ml-6 sm:mr-12">
          <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center border-2 border-foreground bg-primary text-primary-foreground">
            <BellRingingIcon className="size-5" weight="fill" />
          </span>{" "}
          <p className="text-sm leading-snug">
            <span className="font-semibold">USCIS updated your case without a new notice.</span>{" "}
            <span className="text-muted-foreground">We emailed you the moment it changed.</span>
          </p>
        </div>
      </div>{" "}
      <figcaption className="mt-5 text-base font-semibold text-muted-foreground">
        Your green card home: every step, where you are, and an email when anything moves. Sample case
      </figcaption>
    </figure>
  );
}

/**
 * The sign-up page's picture follows the answer to "Which one are you?": the green card home for someone waiting on
 * theirs (the larger group, so it's also what shows before an answer), the case manager's dashboard for someone
 * managing cases.
 */
export function SignupPicture({ children }: { children: ReactNode }): ReactNode {
  const side = useSignupSide();
  return side === "managing" ? children : <GreenCardPreview />;
}

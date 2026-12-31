"use client";

import { useState, type ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";
import { CaretRightIcon, CheckIcon, XIcon } from "@phosphor-icons/react";
import { api } from "@convex/_generated/api";
import { useOnboarding } from "./OnboardingProvider";
import { CHECKLIST_ITEMS } from "@/lib/onboarding/constants";
import { waitingChecklist } from "@/lib/onboarding/waitingChecklist";
import { homeAlertsFrom } from "@/lib/greenCard/build";
import { caseDates } from "@/lib/timeline/fitWindow";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { pushWithProgress } from "@/lib/navigationProgress";
import { CARD_TITLE } from "@/lib/pageTitle";

/**
 * "Getting started" on the dashboard, for the account's side. The case manager's list is stored step by step (create
 * a case, add its dates, the calendar, Settings). Someone waiting on their own green card gets the steps that make
 * their home theirs, fitted to their own road (waitingChecklist) and each ticked by what the account holds. Hidden
 * until the side is known, and once dismissed.
 */
export function OnboardingChecklist() {
  const { side, isChecklistDismissed } = useOnboarding();
  if (isChecklistDismissed || side === null) return null;
  return side === "waiting" ? <WaitingChecklist /> : <ManagingChecklist />;
}

/**
 * The frame both lists share: the heading, the dismiss, the progress bar, then the steps. The account made is the
 * first step, already ticked, as setup's bar counts it: the list never starts at nothing.
 */
function ChecklistFrame({ done: stepsDone, total: steps, children }: { done: number; total: number; children: ReactNode }) {
  const { dismissChecklist } = useOnboarding();
  // The dismiss under way: the button says so and can't be pressed twice. A failure is reported by the
  // provider's dismissChecklist, which catches it.
  const [dismissing, setDismissing] = useState(false);
  const done = stepsDone + 1;
  const total = steps + 1;
  const progressPercent = Math.round((done / total) * 100);

  return (
    <section data-tour="onboarding-checklist" aria-labelledby="getting-started-title" className="bg-tint">
      <div className="flex items-start justify-between p-4 pb-3">
        <div>
          <h2 id="getting-started-title" className={CARD_TITLE}>
            Getting started
          </h2>{" "}
          <p className="text-sm text-muted-foreground">
            A few steps to finish setting up your account
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            if (dismissing) return;
            setDismissing(true);
            try {
              await dismissChecklist();
            } finally {
              setDismissing(false);
            }
          }}
          disabled={dismissing}
          aria-busy={dismissing}
          className="flex-shrink-0 p-2 -mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
          aria-label="Dismiss checklist"
        >
          <XIcon className="w-4 h-4" />
        </button>
      </div>

      {/* Progress bar */}
      <div className="mx-4 mb-3">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-sm font-semibold">
            {done}/{total} complete
          </span>
        </div>
        <div className="h-1.5 bg-muted">
          <div className="h-full bg-primary-text" style={{ width: `${progressPercent}%` }} />
        </div>
      </div>

      <div className="px-4 pb-4 space-y-1">
        <div className={ROW}>
          <StepFace label="Make your account" description="" complete clickable={false} />
        </div>
        {children}
      </div>
    </section>
  );
}

/** One step's box and words; the caller makes it a button or a link. */
function StepFace({ label, description, complete, clickable }: { label: string; description: string; complete: boolean; clickable: boolean }) {
  return (
    <>
      <div
        className={cn(
          "flex-shrink-0 w-5 h-5 flex items-center justify-center border",
          complete ? "border-primary-text bg-primary-text" : "border-input bg-card"
        )}
      >
        {complete && <CheckIcon className="size-3 text-background" aria-hidden="true" />}
      </div>{" "}
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm font-medium", complete && "line-through text-muted-foreground")}>
          {keepWhole(label)}
        </p>
        {!complete && (
          <p className="text-sm text-muted-foreground">
            {keepWhole(description)}
          </p>
        )}
      </div>
      {clickable && <CaretRightIcon className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />}
    </>
  );
}

const ROW = "w-full flex items-center gap-3 p-2.5 min-h-[44px] text-left transition-colors duration-150";

function ManagingChecklist() {
  const router = useRouter();
  const { completedChecklistItems } = useOnboarding();
  // The two steps about cases are read from the account's own, however one was added; the sample never counts. Setup also
  // records the first.
  const cases = useQuery(api.cases.list, {});
  const own = (cases ?? []).filter((c) => !c.isSample);
  const isDone = (id: string) =>
    id === "add_dates"
      ? own.some((c) => caseDates(c).some(Boolean))
      : completedChecklistItems.some((done) => done === id) || (id === "create_case" && own.length > 0);
  const completedCount = CHECKLIST_ITEMS.filter((item) => isDone(item.id)).length;

  const handleItemClick = (itemId: string, href?: string) => {
    if (itemId === "try_assistant") {
      window.dispatchEvent(new CustomEvent("open-chat-widget"));
      return;
    }
    if (href) {
      pushWithProgress(router, href);
    }
  };

  return (
    <ChecklistFrame done={completedCount} total={CHECKLIST_ITEMS.length}>
      {CHECKLIST_ITEMS.map((item) => {
        const isComplete = isDone(item.id);
        const isClickable = !isComplete && (!!item.href || item.id === "try_assistant");
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => handleItemClick(item.id, item.href)}
            disabled={!isClickable}
            className={cn(ROW, isClickable ? "cursor-pointer hover:bg-muted" : "cursor-default")}
          >
            <StepFace label={item.label} description={item.description} complete={isComplete} clickable={isClickable} />
          </button>
        );
      })}
    </ChecklistFrame>
  );
}

/**
 * The waiting side's steps for their own road (src/lib/onboarding/waitingChecklist.ts), each ticked by what the
 * account holds: its cases (the sample and a household member's never count), the receipts it holds or follows, and
 * what it follows. Nothing shows until all three are read.
 */
function WaitingChecklist() {
  const cases = useQuery(api.cases.list, {});
  const receipts = useQuery(api.caseReceipts.mine);
  const prefs = useQuery(api.emailPrefs.mine);
  if (cases === undefined || receipts === undefined || prefs === undefined) return null;

  // Read as the green card home reads it: a backend a release behind answers without `followed`.
  const held = (receipts?.receipts ?? []).length + (receipts?.followed ?? []).length;
  const items = waitingChecklist({ cases, receipts: held, alerts: homeAlertsFrom(prefs).length });
  const completedCount = items.filter((item) => item.done).length;

  return (
    <ChecklistFrame done={completedCount} total={items.length}>
      {items.map((item) =>
        item.done ? (
          <div key={item.id} className={ROW}>
            <StepFace label={item.label} description={item.description} complete clickable={false} />
          </div>
        ) : (
          <IntentLink key={item.id} href={item.href} className={cn(ROW, "hover:bg-muted")}>
            <StepFace label={item.label} description={item.description} complete={false} clickable />
          </IntentLink>
        ),
      )}
    </ChecklistFrame>
  );
}

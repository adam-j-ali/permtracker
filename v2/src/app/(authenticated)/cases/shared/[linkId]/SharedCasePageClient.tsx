"use client";

/**
 * A case another account keeps for this one, read through its link (convex/clientCaseLinks.ts, sharedCase). The
 * case page's reading parts only: the heading, the stage, DOL's live status, the road to the green card, the
 * timeline and the case's numbers. Nothing here edits, deletes or uploads, and the server refuses the client every
 * change to the case anyway. The client can turn on DOL's status alert for their own address, and remove the case
 * from their account.
 */

import { use, useEffect, useId, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";
import { BellIcon, ListNumbersIcon, SignOutIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { caseTitle } from "@convex/lib/caseLabel";
import { entityHref } from "@/lib/entityPayload";
import { inviterAtStart } from "@convex/lib/clientCaseLinks";
import { longDate, shortDate } from "@convex/lib/months";
import { watchableReceipt } from "@convex/lib/uscisWatch";
import { AppBreadcrumb } from "../../../components/AppBreadcrumb";
import { YourAccountBesideFirm } from "@/components/cases/shared/AccountBesideFirm";
import { AsksForYou } from "@/components/cases/shared/ClientAsks";
import { SuggestADate } from "@/components/cases/shared/SuggestedDates";
import { useCaseStepEstimate } from "@/components/cases/detail/CaseEstimateSection";
import { RoadNow } from "@/components/cases/detail/RoadNow";
import { YourTimeline } from "@/components/cases/detail/YourTimeline";
import { RoadSteps } from "@/components/timeline/RoadSteps";
import { useRoadLegs } from "@/components/timeline/useRoadLegs";
import { LiveStatusChip } from "@/components/cases/LiveStatusChip";
import { NotLegalAdviceNotice } from "@/components/legal/NotLegalAdviceNotice";
import { CaseStageBadge } from "@/components/status/case-stage-badge";
import { ProgressStatusBadge } from "@/components/status/progress-status-badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { NvcOwnMore } from "@/components/consular/NvcOwnMore";
import { keepWhole } from "@/components/ui/keep-whole";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { needsStepFigures, roadEstimateLines, roadEstimateWindow, roadStepLines } from "@/lib/caseRoadView";
import { useNvcOwnDay } from "@/hooks/useNvcOwnDay";
import { useClearanceNow } from "@/hooks/useClearanceFor";
import { useStepFigures } from "@/hooks/useStepFigures";
import { normaliseCaseNumber } from "@/lib/caseNumberShape";
import { longWait } from "@/lib/greenCard/answer";
import { caseRoadOf, petitionFormOf, shownProgress } from "@/lib/perm";
import { dolCasePageHref } from "@/lib/cases/publicLinks";
import { myStepAnchor, stepAnchor } from "@/lib/cases/stepLink";
import type { MyRoadStep } from "@/lib/myCase/road";
import { pushWithProgress } from "@/lib/navigationProgress";
import { readerToday } from "@/lib/readerToday";
import { easternDay } from "@/lib/time";
import { sharedRoadView } from "@/lib/sharedRoad";
import { toast } from "@/lib/toast";
import { visaTimelineOf } from "@/lib/myCase/accountCalendar";
import { APP_PAGE_TITLE, CARD_TITLE } from "@/lib/pageTitle";

type Shared = NonNullable<ReturnType<typeof useQuery<typeof api.clientCaseLinks.sharedCase>>>;
type SharedCase = Shared["case"];

/** The page's skeleton while the case loads: the heading, its badges, the road and the timeline. */
export function SharedCaseSkeleton() {
  return (
    <div className="space-y-8" aria-busy={true}>
      <div className="space-y-4">
        <Skeleton variant="line" className="h-5 w-40" />
        <Skeleton variant="line" className="h-9 w-72 max-w-full" />
        <Skeleton variant="line" className="h-5 w-56" />
        <div className="flex flex-wrap gap-2">
          <Skeleton variant="line" className="h-7 w-40" />
          <Skeleton variant="line" className="h-7 w-24" />
        </div>
      </div>
      <Skeleton variant="block" className="h-40" />
      <Skeleton variant="block" className="h-48" />
    </div>
  );
}

/**
 * The case's DOL case numbers and USCIS receipt numbers, as it holds them, each with the site's own lookup of it: the
 * page a reader would reach by typing the number. A number the lookups can't read is printed alone.
 */
function caseNumbers(c: SharedCase): { label: string; value: string; href: string | null }[] {
  const dol: [string, string | undefined][] = [
    ["DOL case number", c.caseNumber],
    ["Wage request case number", c.pwdCaseNumber],
    ["PERM case number", c.eta9089CaseNumber],
  ];
  const uscis: [string, string | undefined][] = [
    ["I-130 receipt", c.i130ReceiptNumber],
    ["I-140 receipt", c.i140ReceiptNumber],
    ["I-485 receipt", c.i485ReceiptNumber],
    ["Supplement J (I-485J) receipt", c.i485jReceiptNumber],
    ["Work permit receipt", c.eadReceiptNumber],
    ["Travel document receipt", c.apReceiptNumber],
  ];
  const read = (rows: [string, string | undefined][], href: (value: string) => string | null) =>
    rows.flatMap(([label, value]) => (value ? [{ label, value, href: href(value) }] : []));
  return [
    ...read(dol, (value) => {
      const n = normaliseCaseNumber(value);
      return n ? `/perm-case-status?case=${encodeURIComponent(n)}` : null;
    }),
    ...read(uscis, (value) => {
      const n = watchableReceipt(value);
      return n ? `/uscis-case-status?receipt=${encodeURIComponent(n)}` : null;
    }),
  ];
}

function AlertsCard({ linkId, alerts, sharedBy }: { linkId: Id<"clientCaseLinks">; alerts: Shared["alerts"]; sharedBy: string }) {
  const id = useId();
  const setAlerts = useMutation(api.clientCaseLinks.setAlerts);
  const [busy, setBusy] = useState(false);
  const [optimistic, setOptimistic] = useState<boolean | null>(null);
  const on = optimistic ?? alerts.state !== "off";

  const toggle = async (next: boolean) => {
    setOptimistic(next);
    setBusy(true);
    try {
      const r = await setAlerts({ linkId, on: next });
      if (r.ok) toast.success(r.message);
      else toast.error(r.message);
    } catch {
      toast.error("The alert couldn't be changed. Try again.");
    } finally {
      setOptimistic(null);
      setBusy(false);
    }
  };

  return (
    <section className="detail-card" aria-labelledby={`${id}-h`}>
      <div className="detail-card-head">
        <h2 id={`${id}-h`} className="flex items-center gap-1.5">
          <BellIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Alerts
        </h2>
      </div>
      <div className="detail-card-body space-y-2">
        {alerts.caseNumber === null ? (
          <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
            {keepWhole(`This case has no DOL case number yet. Alerts can start once ${sharedBy} adds one.`)}
          </p>
        ) : (
          <>
            <span className="flex min-h-11 items-center gap-3">
              {/* The track is drawn 24px tall; its tap area reaches 44px, and the label beside it toggles it too. */}
              <Switch
                id={`${id}-switch`}
                checked={on}
                disabled={busy}
                onCheckedChange={(next) => void toggle(next)}
                className="relative after:absolute after:-inset-y-2.5 after:inset-x-0 after:content-['']"
              />{" "}
              <label htmlFor={`${id}-switch`} className="text-base font-semibold">
                Email me when DOL&apos;s status changes
              </label>
            </span>{" "}
            <p className="text-sm text-muted-foreground">
              {alerts.state === "waiting"
                ? "Check your inbox to confirm your address first. The alert starts once the address is confirmed."
                : <>One email to your own address when DOL&apos;s status for <span data-private>{alerts.caseNumber}</span> changes, with a link to stop.</>}
            </p>
          </>
        )}
      </div>
    </section>
  );
}

function LeaveCard({ linkId, sharedBy }: { linkId: Id<"clientCaseLinks">; sharedBy: string }) {
  const id = useId();
  const router = useRouter();
  const leave = useMutation(api.clientCaseLinks.leave);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    try {
      await leave({ linkId });
      toast.success("Removed. The case is no longer in your account.");
      pushWithProgress(router, "/cases");
    } catch {
      toast.error("Couldn't remove the case. Try again.");
      setBusy(false);
    }
  };

  return (
    <section className="detail-card" aria-labelledby={`${id}-h`}>
      <div className="detail-card-head">
        <h2 id={`${id}-h`} className="flex items-center gap-1.5">
          <SignOutIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Remove this case
        </h2>
      </div>
      <div className="detail-card-body space-y-3">
        <p className="text-base text-muted-foreground [overflow-wrap:anywhere]">
          {keepWhole(
            `Take the case out of your account. ${inviterAtStart(sharedBy)} keeps the case, and sees only that the link ended. To see the case again, you'd need a new invitation.`,
          )}
        </p>{" "}
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setConfirming(true)}>
          Remove from my account
        </Button>
      </div>
      <AlertDialog open={confirming} onOpenChange={(open) => (open || busy ? null : setConfirming(false))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this case from your account?</AlertDialogTitle>
            <AlertDialogDescription>
              The case leaves your account at once, and an alert you turned on here stops.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Keep this case</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                void remove();
              }}
              disabled={busy}
              aria-busy={busy}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

/** Whether a visa number is available this month for the shared case, read again when it changes; null until it's told. */
function useSharedVisa(linkId: string, updatedAt: number): boolean | null {
  const ask = useAction(api.clientCaseLinks.sharedVisaCurrent);
  const [current, setCurrent] = useState<boolean | null>(null);
  useEffect(() => {
    let live = true;
    ask({ linkId })
      .then((r) => {
        if (live) setCurrent(r);
      })
      .catch(() => {
        // Unread, the step stays unticked.
        if (live) setCurrent(null);
      });
    return () => {
      live = false;
    };
  }, [ask, linkId, updatedAt]);
  return current;
}

function SharedCase({ shared }: { shared: Shared }) {
  const c = shared.case;
  const title = caseTitle({ employerName: c.employerName, caseNumber: c.caseNumber });
  const today = readerToday();
  const shown = shownProgress(c, today);
  const numbers = caseNumbers(c);
  const visaCurrent = useSharedVisa(shared.linkId, c.updatedAt);
  const dolNumber = c.caseNumber ? normaliseCaseNumber(c.caseNumber) : null;
  // The same estimate under each step as the case page shows its keeper: DOL's queue for the PERM or wage request,
  // and the best window for a pending I-140 or I-485, from the one estimator both pages read.
  const dayOf = (iso: string) => shortDate(iso) ?? iso;
  const fields = c as unknown as Record<string, unknown>;
  const office = typeof fields.i485FieldOffice === "string" ? fields.i485FieldOffice : null;
  const stepFigures = useStepFigures(needsStepFigures(fields), office, c.caseBasis ?? null, fields);
  // At the National Visa Center, when it should reach the case's own day (src/lib/nvcOwnDay.ts).
  const nvc = useNvcOwnDay(c, today).own;
  const estimate = useCaseStepEstimate(c);
  const withVisa = { ...c, visaCurrent };
  const { legs, paceOnTheWay } = useRoadLegs(withVisa as unknown as Record<string, unknown>, today, { timeline: visaTimelineOf(fields, today) ?? undefined });
  const lines = { ...roadEstimateLines(estimate, dayOf), ...roadStepLines(stepFigures.figures, withVisa, dayOf) };
  const under = nvc
    ? {
        consular: (
          <>
            <p className="text-base font-semibold">{keepWhole(nvc.line)}</p> <NvcOwnMore own={nvc} />
          </>
        ),
      }
    : {};

  return (
    <div className="space-y-8">
      <header className="space-y-4">
        <AppBreadcrumb steps={[{ href: "/cases", label: "Cases" }]} current={title} currentIsPrivate />
        <div className="min-w-0">
          <h1 className={`${APP_PAGE_TITLE} [overflow-wrap:anywhere]`} data-private>
            {keepWhole(title)}
          </h1>{" "}
          {c.positionTitle ? (
            <p className="mt-1 text-base text-muted-foreground [overflow-wrap:anywhere]">{keepWhole(c.positionTitle)}</p>
          ) : null}{" "}
          <p className="mt-2 text-base [overflow-wrap:anywhere]">
            {keepWhole(
              `Shared with you by ${shared.sharedBy} on ${longDate(easternDay(shared.acceptedAt))}. This page is read-only: only they can change the case.`,
            )}
          </p>{" "}
          {shared.firm ? (
            <p className="mt-1 text-base [overflow-wrap:anywhere]">
              Law firm:{" "}
              <a href={entityHref("attorney", shared.firm.slug)} target="_blank" rel="noopener" className="link font-semibold">
                {shared.firm.name}
              </a>
            </p>
          ) : null}
        </div>{" "}
        <div className="flex flex-wrap items-center gap-2">
          {dolNumber ? (
            <a
              href={`/perm-case-status?case=${encodeURIComponent(dolNumber)}`}
              target="_blank"
              rel="noopener"
              title={`${dolNumber}: check DOL's live status`}
              className="link group/number inline-flex min-h-11 max-w-[220px] items-center"
              data-private
            >
              <span className="block truncate border-2 border-border px-3 py-1 font-mono text-sm group-hover/number:bg-primary">{dolNumber}</span>
            </a>
          ) : null}{" "}
          <CaseStageBadge stage={c.caseStatus} petitionForm={petitionFormOf(c)} now />{" "}
          {c.caseStatus === "closed" ? null : <ProgressStatusBadge status={shown.progressStatus} waitingDaysLeft={shown.waitingDaysLeft} underAudit={shown.underAudit} />}{" "}
          {c.liveStatus ? <LiveStatusChip status={c.liveStatus} href={dolCasePageHref(dolNumber)} /> : null}{" "}
          <Badge className="font-normal">Read-only</Badge>
        </div>
      </header>

      <AsksForYou linkId={shared.linkId} sharedBy={shared.sharedBy} />

      <RoadNow
        title="Your road to the green card"
        steps={sharedRoadView(c, visaCurrent)}
        window={roadEstimateWindow(estimate, stepFigures.figures, withVisa)}
        lines={lines}
        long={longWait(estimate, today)}
        under={under}
        today={today}
        mine
        hrefFor={(key) => `#${stepAnchor(key)}`}
      />

      <section aria-labelledby="shared-steps-h">
        <h2 id="shared-steps-h" className={CARD_TITLE}>
          Step by step
        </h2>{" "}
        <div className="mt-4">
          <RoadSteps label="Your case, step by step" legs={legs} paceOnTheWay={paceOnTheWay} today={today} Heading="h3" idOf={(key) => myStepAnchor(key as MyRoadStep["key"], caseRoadOf(c) === "family")} />
        </div>{" "}
        <div className="mt-6">
          <YourTimeline caseData={c} today={today} />
        </div>
      </section>

      <SuggestADate linkId={shared.linkId} sharedBy={shared.sharedBy} />

      {numbers.length > 0 ? (
        <section className="detail-card" aria-labelledby="shared-numbers-h">
          <div className="detail-card-head">
            <h2 id="shared-numbers-h" className="flex items-center gap-1.5">
              <ListNumbersIcon className="h-3.5 w-3.5" aria-hidden="true" />
              Case and receipt numbers
            </h2>
          </div>
          <dl className="detail-card-body grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
            {numbers.map((n) => (
              <div key={n.label}>
                <dt className="text-sm text-muted-foreground">{keepWhole(n.label)}</dt>{" "}
                <dd className="font-mono text-base [overflow-wrap:anywhere]" data-private>
                  {n.href ? (
                    <a href={n.href} target="_blank" rel="noopener" title="Check the status now" className="link inline-flex min-h-11 items-center">
                      {n.value}
                    </a>
                  ) : (
                    n.value
                  )}
                </dd>
              </div>
            ))}
          </dl>{" "}
          {numbers.some((n) => n.href) ? (
            <p className="px-4 pb-4 text-sm text-muted-foreground">
              Open a number to check the status now, or to get an email when the status changes.
            </p>
          ) : null}
        </section>
      ) : null}

      <YourAccountBesideFirm linkId={shared.linkId} sharedBy={shared.sharedBy} />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 [&>*]:min-w-0">
        <AlertsCard linkId={shared.linkId} alerts={shared.alerts} sharedBy={shared.sharedBy} />
        <LeaveCard linkId={shared.linkId} sharedBy={shared.sharedBy} />
      </div>

      <footer className="space-y-3 border-t border-border pt-4">
        <NotLegalAdviceNotice variant="deadline" className="border-t-0 pt-0" />
      </footer>
    </div>
  );
}

export function SharedCasePageClient({ params }: { params: Promise<{ linkId: string }> }) {
  const { linkId } = use(params);
  const router = useRouter();
  useClearanceNow();
  const shared = useQuery(api.clientCaseLinks.sharedCase, { linkId });

  if (shared === undefined) return <SharedCaseSkeleton />;
  if (shared === null) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center space-y-4 text-center">
        <h1 className={APP_PAGE_TITLE}>This case isn&apos;t shared with you</h1>{" "}
        <p className="text-muted-foreground">The link may have ended, or the case was deleted.</p>{" "}
        <Button className="min-h-11" onClick={() => pushWithProgress(router, "/cases")}>
          Back to cases
        </Button>
      </div>
    );
  }
  return <SharedCase shared={shared} />;
}

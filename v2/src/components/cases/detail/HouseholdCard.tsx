"use client";

import { useId, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { PlusIcon, UsersThreeIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { formatCaseStatus } from "@convex/lib/notificationHelpers";
import { Button, buttonVariants } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { Fold } from "@/components/ui/fold";
import { keepRowFocus } from "@/components/ui/keep-row-focus";
import { Label } from "@/components/ui/label";
import { keepWhole } from "@/components/ui/keep-whole";
import { useH4StatusOpen } from "@/hooks/useH4StatusOpen";
import { useOpenRoads } from "@/hooks/useOpenRoads";
import { plainError } from "@/lib/caseWriteErrors";
import { pushWithProgress } from "@/lib/navigationProgress";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { FIELD_BOX } from "@/lib/fieldBox";

const ROLE_LABEL = { spouse: "Spouse", child: "Child" } as const;
type HouseholdRole = keyof typeof ROLE_LABEL;

type Summary = {
  caseId: Id<"cases">;
  name: string;
  caseStatus: string;
  /** Where the case stands in its own road's words, and whether that's the only way to say it (absent from an older server). */
  step?: string;
  stepOnly?: boolean;
  /** The petition's own form, when it isn't the I-140. */
  petitionForm?: string;
  role: "spouse" | "child" | null;
  receipts: { form: string; receipt: string }[];
  /** The person's own road (absent from a server older than this page). */
  ownRoad?: boolean;
  /** The name its owner gave the case (absent from a server older than this page). */
  roadName?: string;
};

function Row({ s, own, current, onUnlink, busy }: { s: Summary; own: boolean; current: boolean; onUnlink?: (pressed: HTMLElement) => void; busy: boolean }) {
  return (
    <li data-row={s.caseId} className="flex items-start justify-between gap-3 py-3 [&>*]:min-w-0">
      <div className="min-w-0">
        <p className="text-base font-bold">
          {current ? (
            <span data-private>{s.name}</span>
          ) : (
            <Link href={`/cases/${s.caseId}`} className="underline underline-offset-2 hover:text-primary" data-private>
              {s.name}
            </Link>
          )}
          {s.role ? <span className="font-normal text-muted-foreground">{` (${ROLE_LABEL[s.role]})`}</span> : null}
        </p>{" "}
        <p className="text-sm text-muted-foreground">{keepWhole(s.step && (own || s.stepOnly) ? s.step : formatCaseStatus(s.caseStatus, s.petitionForm))}</p>{" "}
        {s.receipts.length > 0 ? (
          <ul className="mt-1 space-y-0.5 text-sm">
            {s.receipts.map((r) => (
              <li key={r.receipt}>
                {keepWhole(r.form)}: <span className="font-mono tabular-nums" data-private>{r.receipt}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>{" "}
      {onUnlink ? (
        <Button data-act="unlink" variant="ghost" size="sm" className="min-h-11 shrink-0 px-0 underline md:pointer-fine:min-h-9" onClick={(e) => onUnlink(e.currentTarget)} disabled={busy}>
          Unlink
        </Button>
      ) : null}
    </li>
  );
}

/** The name a household row shows: the one its owner gave it, else a case with no name of its own is named for whose it is, on the person's own side. */
function rowName(s: Summary, own: boolean): string {
  if (s.roadName) return s.roadName;
  if (own && s.role === null && s.ownRoad === true) return "Your case";
  if (!own || s.name !== UNNAMED) return s.name;
  return s.role === "spouse" ? "Your spouse's case" : s.role === "child" ? "Your child's case" : "Your case";
}

/** householdSummary's name for a case with no beneficiary and no employer (convex/households.ts). */
const UNNAMED = "A case";

/**
 * Starts a spouse's or child's case. On the person's own side (`own`) it's made at once, linked to the main applicant's
 * case (myRoad.start), and its page opens to fill in; on a case manager's side it's the case form, then linked here.
 */
function AddFamilyCase({ own, mainCaseId, follows }: { own: boolean; mainCaseId: Id<"cases">; follows: boolean }) {
  const start = useMutation(api.myRoad.start);
  const router = useRouter();
  const [busy, setBusy] = useState<HouseholdRole | null>(null);
  const [asking, setAsking] = useState<HouseholdRole | null>(null);
  if (!own) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-base">
        <Link href="/cases/new" className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
          <PlusIcon className="size-4" weight="bold" aria-hidden="true" /> Add a spouse&apos;s or child&apos;s case
        </Link>{" "}
        <span className="text-muted-foreground">Then link it here.</span>
      </p>
    );
  }
  const add = async (whose: HouseholdRole, derivative: boolean) => {
    setBusy(whose);
    try {
      const { caseId } = await start({ whose, mainCaseId, derivative });
      pushWithProgress(router, `/cases/${caseId}`);
    } catch (e) {
      toast.error(plainError(e, "That case couldn’t be started just now. Try again in a minute."));
      setBusy(null);
    }
  };
  // First, whether they're on this petition or have one of their own: on it, the case has no PERM or I-140 of its own.
  if (asking) {
    const who = asking === "spouse" ? "your spouse" : "your child";
    return (
      <fieldset className="space-y-3" aria-describedby={`${mainCaseId}-on-case-help`}>
        <legend className="font-heading text-lg font-bold">{`Is ${who} on your case?`}</legend>
        <p id={`${mainCaseId}-on-case-help`} className="text-base text-muted-foreground">
          {`On your case, ${who} gets a green card through your petition, with your category and priority date. With a case of their own, they have their own petition.`}
        </p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
          <Button className="min-h-11" onClick={() => void add(asking, true)} disabled={busy !== null} loading={busy === asking}>
            On my case
          </Button>
          <Button variant="outline" className="min-h-11" onClick={() => void add(asking, false)} disabled={busy !== null}>
            A case of their own
          </Button>
        </div>
        <Button variant="ghost" className="min-h-11 px-0 underline" onClick={() => setAsking(null)} disabled={busy !== null}>
          Back
        </Button>
      </fieldset>
    );
  }
  return (
    <div className="flex flex-wrap gap-3">
      {(["spouse", "child"] as const).map((r) => (
        <Button key={r} variant="outline" className="min-h-11" onClick={() => (follows ? setAsking(r) : void add(r, false))} disabled={busy !== null} loading={!follows && busy === r}>
          <PlusIcon className="size-4" weight="bold" aria-hidden="true" /> {r === "spouse" ? "Add your spouse’s case" : "Add your child’s case"}
        </Button>
      ))}
    </div>
  );
}

/**
 * Starts one kind of family case, linked to the main case, and opens it to fill in: an H-1B worker's spouse's work
 * permit, a spouse's or child's H-4 status (`statusOnly`), or a K-1's child, a K-2.
 */
function AddOneCase({ mainCaseId, whose, label, h4 = false, statusOnly = false }: { mainCaseId: Id<"cases">; whose: HouseholdRole; label: string; h4?: boolean; statusOnly?: boolean }) {
  const start = useMutation(api.myRoad.start);
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const add = async () => {
    setBusy(true);
    try {
      const { caseId } = await start({ whose, mainCaseId, ...(h4 ? { h4 } : {}), ...(statusOnly ? { statusOnly } : {}) });
      pushWithProgress(router, `/cases/${caseId}`);
    } catch (e) {
      toast.error(plainError(e, "That case couldn’t be started just now. Try again in a minute."));
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" className="min-h-11" onClick={() => void add()} disabled={busy} loading={busy}>
      <PlusIcon className="size-4" weight="bold" aria-hidden="true" /> {keepWhole(label)}
    </Button>
  );
}

/** The H-4 cases a worker can start for their family: a spouse's work permit, and either's status while that kind is open. */
function AddH4Cases({ mainCaseId, statusOpen }: { mainCaseId: Id<"cases">; statusOpen: boolean }) {
  return (
    <div className="flex flex-wrap gap-3">
      <AddOneCase mainCaseId={mainCaseId} whose="spouse" h4 label="Add your spouse’s H-4 work permit" />{" "}
      {statusOpen ? (
        <>
          <AddOneCase mainCaseId={mainCaseId} whose="spouse" h4 statusOnly label="Add your spouse’s H-4 status" />{" "}
          <AddOneCase mainCaseId={mainCaseId} whose="child" h4 statusOnly label="Add your child’s H-4 status" />
        </>
      ) : null}
    </div>
  );
}

/**
 * The household view on a case's page (convex/households.ts): the main applicant's case and the spouse's and children's
 * cases linked to it, each with its stage and receipt numbers, a way to link another of your cases or unlink one, and,
 * from the main applicant's case, a way to start a spouse's or child's case. `own`: the person's own side, where that
 * case is made and linked in one tap. `h1b`: the case is an H-1B, whose family is in H-4 status through it; there a
 * person can start their spouse's work permit case and either's H-4 status, each only while that kind is open. `k1`: the case is a K-1, whose
 * children are K-2s on its petition: only a child's case can be started from it.
 * `worker`: the case is a green card through a job still under way, whose worker is often on an H-1B: the H-4 cases are offered too.
 * `follows`: false where no spouse or child gets a green card through the case (familyFollowsCase).
 */
export function HouseholdCard({ caseId, own = false, h1b = false, k1 = false, worker = false, follows = true }: { caseId: Id<"cases">; own?: boolean; h1b?: boolean; k1?: boolean; worker?: boolean; follows?: boolean }) {
  const id = useId();
  const view = useQuery(api.households.forCase, { caseId });
  const link = useMutation(api.households.link);
  const unlink = useMutation(api.households.unlink);
  const [pick, setPick] = useState("");
  const [role, setRole] = useState<HouseholdRole>("spouse");
  const [busy, setBusy] = useState(false);
  const { h4: h4Open, k1: k1Open } = useOpenRoads();
  const statusOpen = useH4StatusOpen();
  // A K-1 brings children on a K-2 (8 CFR 214.2(k)(3)), never a spouse.
  const roles: readonly HouseholdRole[] = k1 ? ["child"] : ["spouse", "child"];
  const linkRole: HouseholdRole = k1 ? "child" : role;

  if (!view) return null;
  // Nothing linked, nothing to link and nothing to start: no card.
  if (h1b && own && !h4Open && view.members.length === 0 && view.candidates.length === 0) return null;

  const doLink = async () => {
    if (!pick) return;
    setBusy(true);
    try {
      const r = await link({ mainCaseId: view.main.caseId, caseId: pick as Id<"cases">, role: linkRole });
      if (r.ok) {
        setPick("");
        toast.success("Linked to this household");
      } else {
        toast.error(r.message);
      }
    } catch {
      toast.error("Couldn’t link that case. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const doUnlink = async (target: Id<"cases">) => {
    setBusy(true);
    try {
      await unlink({ caseId: target });
      toast.success("Unlinked. The case stands on its own again.");
    } catch {
      toast.error("Couldn’t unlink it. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const everyone: Summary[] = [view.main, ...view.members];

  return (
    <section className="detail-card" aria-labelledby={`${id}-h`} data-rows="">
      <div className="detail-card-head">
        <h2 id={`${id}-h`} data-rows-heading="" tabIndex={-1} className="flex items-center gap-1.5">
          <UsersThreeIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {own ? "Your family's cases" : h1b ? "This worker's family" : "The family's cases"}
        </h2>
      </div>
      <div className="detail-card-body space-y-4">
        <p className="text-base text-muted-foreground">
          {h1b
            ? keepWhole(
                own
                  ? "Your spouse and unmarried children under 21 can have H-4 status through your H-1B. Link their cases to follow each one here; every case keeps its own dates and alerts."
                  : "Link the cases of this worker's spouse and children, who can have H-4 status through the H-1B. Linking changes nothing in any case.",
              )
            : k1
            ? keepWhole(
                own
                  ? "Your unmarried children under 21 can come on a K-2 visa through your I-129F. Add theirs to follow each one here; every case keeps its own dates and alerts."
                  : "Link the cases of this person's children, who can come on a K-2 visa through the I-129F. Linking changes nothing in any case.",
              )
            : own && !follows
            ? "Add a spouse's or child's own case to follow it here beside yours. Every case keeps its own dates and alerts."
            : own
            ? "Your spouse and unmarried children under 21 can usually get their green cards through your case. Add theirs to follow each one here; every case keeps its own dates and alerts."
            : "Link derivative applications to the main applicant's case. Linking changes nothing in any case."}
        </p>{" "}
        {view.members.length > 0 ? (
          <ul className="divide-y-2 divide-border border-y-2 border-border">
            {everyone.map((s) => (
              <Row
                key={s.caseId}
                s={{ ...s, name: rowName(s, own) }}
                own={own}
                current={s.caseId === caseId}
                busy={busy}
                onUnlink={
                  s.role && (view.isMain || s.caseId === caseId)
                    ? (pressed) => {
                        const back = keepRowFocus(pressed);
                        void doUnlink(s.caseId).then(back);
                      }
                    : undefined
                }
              />
            ))}
          </ul>
        ) : null}{" "}
        {view.isMain && view.candidates.length > 0 ? (
          <Fold name="link-a-case" summary="Link a case you've already added" filled={view.members.length === 0}>
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <div>
                  <Label htmlFor={`${id}-case`} className="text-sm font-bold">
                    Link another of your cases
                  </Label>
                  <select
                    id={`${id}-case`}
                    data-private
                    value={pick}
                    onChange={(e) => setPick(e.target.value)}
                    className={`mt-2 w-full ${FIELD_BOX}`}
                  >
                    <option value="">Pick a case</option>
                    {view.candidates.map((c) => (
                      <option key={c.caseId} value={c.caseId}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>{" "}
                <fieldset>
                  <legend className="text-sm font-bold">Whose case is it?</legend>
                  <div className="mt-2 flex gap-2">
                    {roles.map((r) => (
                      <label
                        key={r}
                        className={cn(
                          choiceVariants({ on: linkRole === r }),
                          "min-h-11 cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
                        )}
                      >
                        <input type="radio" name={`${id}-role`} value={r} checked={linkRole === r} onChange={() => setRole(r)} className="sr-only" />
                        {ROLE_LABEL[r]}
                      </label>
                    ))}
                  </div>
                </fieldset>
              </div>{" "}
              <Button onClick={() => void doLink()} disabled={!pick || busy} loading={busy} loadingText="Linking…" className="min-h-11">
                Link to this household
              </Button>
            </div>
          </Fold>
        ) : null}{" "}
        {!view.isMain ? (
          <p className="text-base text-muted-foreground">
            This case is linked to the main applicant&apos;s case,{" "}
            <Link href={`/cases/${view.main.caseId}`} className="font-bold underline underline-offset-2" data-private>
              {rowName(view.main, own)}
            </Link>
            . Link more family cases from there.
          </p>
        ) : (
          // From the main applicant's case, with or without a case to link: a spouse's or child's case is one tap away.
          own && (h1b || k1) ? (
            h1b && h4Open ? (
              <AddH4Cases mainCaseId={view.main.caseId} statusOpen={statusOpen} />
            ) : k1 && k1Open ? (
              <AddOneCase mainCaseId={view.main.caseId} whose="child" label="Add your child’s K-2 case" />
            ) : null
          ) : (
            <>
              <AddFamilyCase own={own} mainCaseId={view.main.caseId} follows={follows} />{" "}
              {own && worker && h4Open ? (
                <Fold name="h4-cases" summary="On an H-1B? Add your family's H-4 cases">
                  <div className="space-y-3">
                    <p className="text-base text-muted-foreground">
                      {keepWhole("Your spouse and children can have H-4 status through it, and your spouse can usually ask for a work permit once your I-140 is approved.")}
                    </p>{" "}
                    <AddH4Cases mainCaseId={view.main.caseId} statusOpen={statusOpen} />
                  </div>
                </Fold>
              ) : null}
            </>
          )
        )}
      </div>
    </section>
  );
}

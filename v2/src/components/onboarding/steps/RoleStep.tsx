"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { SignupSidePicker } from "@/components/auth/SignupSidePicker";
import { ONBOARDING_ROLES } from "@/lib/onboarding/constants";
import type { UserRole } from "@/lib/onboarding/types";
import { BriefcaseIcon, BuildingIcon as Building2, CaretRightIcon, QuestionIcon as HelpCircle, ScalesIcon as Scale, UserCheckIcon } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";
import { handleOperationError } from "@/lib/errors";
import { retryBriefly } from "@/lib/onboarding/retryBriefly";
import { audienceOf, MANAGING_ROLE, OWN_CASE_ROLE, type Side } from "@/lib/audience";
import { WaitingSetup } from "./WaitingSetup";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Scale,
  Briefcase: BriefcaseIcon,
  Building2,
  UserCheck: UserCheckIcon,
  HelpCircle,
};

/** The jobs on the managing side, asked once the side is known. */
const PRACTICE_CHOICES = ONBOARDING_ROLES.filter(({ role }) => role !== OWN_CASE_ROLE && role !== "Other");

interface RoleStepProps {
  onNext: () => void;
}

/**
 * Setup's second step asks only what isn't known yet. The side is asked on the sign-up page and saved as the role
 * (OnboardingProvider), so: someone waiting on their own green card goes straight to adding their case; someone
 * managing cases is asked which job, which they may skip; and an account whose answer was lost (another browser, a
 * blocked store) is asked the same two-way question here.
 *
 * The role is saved FIRST, then routed: how many people pick each side is the measure of beneficiary demand.
 */
export function RoleStep({ onNext }: RoleStepProps) {
  const profile = useQuery(api.users.currentUserProfile);
  const saveRole = useMutation(api.onboarding.saveOnboardingRole);
  const [side, setSide] = useState<Side | null>(null);
  const [sideMissing, setSideMissing] = useState(false);
  const [selectedRole, setSelectedRole] = useState<UserRole | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  if (profile === undefined) return null;
  const audience = audienceOf(profile?.jobTitle);

  // The person the case is about is offered their case, never the caseload steps: they have one case, didn't file it
  // and can't edit it. "Other" takes the same path, as the waiting side.
  if (audience === "own-case" || audience === "other") return <WaitingSetup />;

  const save = async (role: UserRole, after: () => void) => {
    setIsSaving(true);
    try {
      await retryBriefly(() => saveRole({ role }));
      after();
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t save your answer. Try again." });
    } finally {
      setIsSaving(false);
    }
  };

  if (audience === "unstated") {
    return (
      <div className="flex flex-col">
        <h2 className="font-heading text-2xl font-bold leading-tight sm:text-3xl">Which one are you?</h2>{" "}
        <p className="mt-2 mb-6 text-base text-muted-foreground">Your home opens on what you need first.</p>{" "}
        <div className="mb-8 w-full max-w-lg">
          <SignupSidePicker
            legendHidden
            value={side}
            onChange={(s) => {
              setSide(s);
              setSideMissing(false);
            }}
            missing={sideMissing}
          />
        </div>{" "}
        <Button
          onClick={() => {
            if (!side) {
              setSideMissing(true);
              return;
            }
            // Saving the waiting answer re-renders this step as the case box; the managing answer asks which job.
            void save(side === "waiting" ? OWN_CASE_ROLE : MANAGING_ROLE, () => {});
          }}
          loading={isSaving}
          loadingText="Saving..."
          size="lg"
          className="w-full sm:w-auto sm:self-start"
        >
          Continue
        </Button>
      </div>
    );
  }

  // The managing side: which job, to word the app for it. One tap saves it and goes on, as the waiting side's first
  // question does; skippable, since "Managing cases" is already saved.
  return (
    <div className="flex flex-col">
      <h2 className="font-heading text-2xl font-bold leading-tight sm:text-3xl">What&apos;s your role?</h2>{" "}
      <p className="mt-2 text-base text-muted-foreground">It words the app for your work.</p>{" "}
      <div className="mt-6 grid w-full grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {PRACTICE_CHOICES.map(({ role, description, icon }) => {
          const Icon = ICON_MAP[icon] ?? HelpCircle;
          const isSelected = (selectedRole ?? profile?.jobTitle) === role;
          return (
            <button
              key={role}
              type="button"
              aria-pressed={isSelected}
              aria-busy={isSaving && selectedRole === role}
              disabled={isSaving}
              onClick={() => {
                setSelectedRole(role);
                void save(role, onNext);
              }}
              className={cn(
                "flex min-h-16 w-full cursor-pointer items-center gap-4 border-2 border-foreground p-3 text-left transition-colors disabled:cursor-wait",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                isSelected ? "bg-primary text-primary-foreground shadow-hard-sm" : "bg-card hover:bg-accent",
              )}
            >
              <span aria-hidden="true" className={cn("flex size-10 shrink-0 items-center justify-center", isSelected ? "bg-card" : "bg-tint")}>
                <Icon className="size-6" />
              </span>{" "}
              <span className="min-w-0 flex-1">
                <span className="block text-base font-semibold leading-snug">{isSaving && selectedRole === role ? "Saving" : role}</span>{" "}
                <span className={cn("block text-sm leading-snug", isSelected ? "text-primary-foreground" : "text-muted-foreground")}>{description}</span>
              </span>
              <CaretRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground" />
            </button>
          );
        })}
      </div>{" "}
      <button
        type="button"
        onClick={onNext}
        disabled={isSaving}
        className="mt-4 inline-flex min-h-11 w-fit items-center text-base text-muted-foreground underline underline-offset-2 hover:text-foreground"
      >
        Skip this
      </button>
    </div>
  );
}

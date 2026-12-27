"use client";

/**
 * Follow policy changes by email (convex/policyAlerts.ts), at the top of /policy-changes: pick the kinds, type an
 * address. An email when one is recorded, at most one a day, until it's stopped.
 */

import { Fragment, useState } from "react";

import { DEFAULT_GROUPS, POLICY_GROUPS, type PolicyGroup } from "@convex/lib/policyGroups";
import { PolicySignup } from "@/components/policy/PolicySignup";
import { cn } from "@/lib/utils";

export function PolicyFollowForm({ className }: { className?: string }) {
  const [groups, setGroups] = useState<readonly PolicyGroup[]>(DEFAULT_GROUPS);
  const toggle = (key: PolicyGroup) => setGroups((g) => (g.includes(key) ? g.filter((k) => k !== key) : [...g, key]));

  return (
    <PolicySignup title="Email me when a policy changes" groups={groups} source="policy-changes" cta="policy-follow" className={className}>
      <fieldset className="mt-3">
        <legend className="text-base">Pick what to hear about. At most one email a day.</legend>{" "}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
          {POLICY_GROUPS.map((g) => {
            const on = groups.includes(g.key);
            return (
              <Fragment key={g.key}>
                <label
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 border-2 px-3 py-2 text-base font-semibold focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
                    on ? "border-foreground bg-primary text-black" : "border-input bg-card hover:bg-tint",
                  )}
                >
                  <input type="checkbox" name="groups" value={g.key} checked={on} onChange={() => toggle(g.key)} className="size-5 shrink-0 accent-black" />
                  {g.label}
                </label>{" "}
              </Fragment>
            );
          })}
        </div>
      </fieldset>
    </PolicySignup>
  );
}

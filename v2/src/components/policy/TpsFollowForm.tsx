"use client";

/**
 * Follow one country's TPS by email, on /tps: a notice that names it, recorded in the policy feed (convex/policyAlerts.ts,
 * the same follow, confirmation and stop links as /policy-changes). Drawn only while the Convex setting
 * TPS_FOLLOW_OPEN is on.
 */
import Link from "next/link";
import { useId, useState } from "react";

import { tpsFollow } from "@convex/lib/policyGroups";
import { PolicySignup } from "@/components/policy/PolicySignup";
import { Label } from "@/components/ui/label";
import { FIELD_BOX } from "@/lib/fieldBox";

export function TpsFollowForm({ countries, className }: { countries: readonly { value: string; label: string }[]; className?: string }) {
  const id = useId();
  const [country, setCountry] = useState(countries[0]?.value ?? "");
  if (!country) return null;

  return (
    <PolicySignup
      title="Email me about one country's TPS"
      groups={[tpsFollow(country)]}
      source="tps"
      cta="tps-follow"
      className={className}
      beside={
        <div>
          <Label htmlFor={id}>Country</Label>{" "}
          <select id={id} name="country" value={country} onChange={(e) => setCountry(e.target.value)} className={`mt-2 h-12 w-full ${FIELD_BOX}`}>
            {countries.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      }
    >
      <p className="mt-2 text-base">When a new notice names it: a re-registration window, an extension or an end. At most one email a day.</p>{" "}
      <p className="mt-2 text-sm text-muted-foreground">
        A court case can change TPS after its end day, and its title seldom names a country. To hear about those too,{" "}
        <Link href="/policy-changes" className="link">
          follow court decisions
        </Link>
        .
      </p>
    </PolicySignup>
  );
}

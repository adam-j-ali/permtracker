"use client";

import { useState } from "react";

import { ConsulateWaitMonths } from "@/components/consular/ConsulateWaitMonths";
import { ChoiceRow } from "@/components/ui/choice-row";
import { SearchParamsBoundary } from "@/hooks/useUrlSearchParams";
import type { PostMonths } from "@/lib/visaWaitCountries";

/** One kind of visa's months at each consulate. */
export interface MonthsKind {
  id: string;
  label: string;
  posts: PostMonths[];
}

/** A country's waits over State's readings, one kind of visa at a time. */
export function CountryWaitMonths({ kinds }: { kinds: MonthsKind[] }) {
  const [picked, setPicked] = useState(kinds[0]?.id ?? "");
  const kind = kinds.find((k) => k.id === picked) ?? kinds[0];
  if (!kind) return null;
  return (
    <>
      {kinds.length > 1 ? (
        <ChoiceRow
          className="mb-4"
          label="Visa"
          options={kinds.map((k) => ({ value: k.id, label: k.label }))}
          value={kind.id}
          onChange={setPicked}
        />
      ) : null}{" "}
      <SearchParamsBoundary>
        <ConsulateWaitMonths key={kind.id} posts={kind.posts} visa={kind.label.toLowerCase()} />
      </SearchParamsBoundary>
    </>
  );
}

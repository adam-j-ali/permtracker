"use client";

import { useState, type ReactNode } from "react";

import { ChoiceRow } from "@/components/ui/choice-row";

/** The reader's own road, work or family: both are in the server's HTML, and the pick only hides the other. */
export function RoadSwitch({ work, family }: { work: ReactNode; family: ReactNode }) {
  const [road, setRoad] = useState<"work" | "family">("work");
  return (
    <>
      <ChoiceRow
        label="Which green card are you waiting on?"
        options={[
          { value: "work", label: "Through work" },
          { value: "family", label: "Through family" },
        ]}
        value={road}
        onChange={setRoad}
      />{" "}
      <div hidden={road !== "work"}>{work}</div>{" "}
      <div hidden={road !== "family"}>{family}</div>
    </>
  );
}

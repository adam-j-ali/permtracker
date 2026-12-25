"use client";

import { useMemo } from "react";

import { TimelinePictures } from "@/components/tools/TimelinePictures";
import { validateTimeline, type TimelineInput } from "@/lib/communityTimeline";
import { easternDay } from "@/lib/time";
import { picturesFromTimeline } from "@/lib/timelinePicture";
import { laborCards, type LaborDates } from "@/lib/timelineTogether";

/**
 * A saved green card timeline as pictures, one per form, from the dates in the form as it stands. Loaded only when
 * its author asks for it (ShareTimeline's "Make a picture"), so the pages carrying the form don't carry the picture code.
 */
export function TimelinePicturePanel({ form, labor }: { form: TimelineInput; /** A saved case's wage request and PERM days. */ labor?: LaborDates }) {
  const result = useMemo(() => {
    // Checked exactly as Save checks it; "today" for a case still waiting is the Eastern day.
    const checked = validateTimeline(form);
    return checked.ok ? { cards: picturesFromTimeline(checked.value, easternDay()), message: null } : { cards: [], message: checked.message };
  }, [form]);
  const before = useMemo(() => (labor ? laborCards(labor, easternDay()) : []), [labor]);
  if (result.message) return <p className="text-base">{result.message} </p>;
  if (result.cards.length === 0) return <p className="text-base">Add a date to your timeline, and its picture shows here. </p>;
  return (
    <div>
      <p className="max-w-prose text-base leading-relaxed text-soft">
        {result.cards.length + before.length > 1 ? "Your whole road in one picture, then one for each form, from your dates." : "Drawn from your dates."} It shows no case number and no name.
      </p>{" "}
      <TimelinePictures cards={result.cards} before={before} event="timeline_picture_shared" className="mt-4" />
    </div>
  );
}

"use client";

import { CharLimit } from "@/components/ui/char-limit";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { INPUT_LIMITS } from "@convex/lib/validation";

import { SocDescriptionSuggestion } from "./SocDescriptionSuggestion";

/** A job description's words, with O*NET's description of the job's code offered as a start. */
export function JobDescriptionText({
  id,
  name,
  description,
  socCode,
  onDescriptionChange,
  disabled = false,
}: {
  id: string;
  name?: string;
  description: string;
  socCode?: string;
  onDescriptionChange: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <>
      <SocDescriptionSuggestion socCode={socCode} description={description} onDescriptionChange={onDescriptionChange} disabled={disabled} />
      <div className="space-y-2">
        <Label htmlFor={id}>Job description</Label>
        <CharLimit max={INPUT_LIMITS.LONG}>
          <Textarea
            id={id}
            name={name}
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            placeholder="The duties and requirements, as the job ads and the ETA 9089 will state them"
            disabled={disabled}
            className="min-h-40 resize-y"
          />
        </CharLimit>
      </div>
    </>
  );
}

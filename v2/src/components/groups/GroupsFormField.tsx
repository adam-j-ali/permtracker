"use client";

import type { Id } from "@convex/_generated/dataModel";
import { useFormSectionContextOptional } from "@/components/forms/useCaseFormSection";
import { groupKey } from "@convex/lib/groups";
import { GroupPicker } from "./GroupPicker";
import { useGroupNames } from "./useGroups";

/** The case form's one field for groups, on the managing side. Saving the form checks the limits (convex/cases.ts). */
export function GroupsFormField({ caseId, className }: { caseId?: Id<"cases">; className?: string }) {
  const form = useFormSectionContextOptional();
  return form?.side === "firm" ? <Field caseId={caseId} className={className} tags={form.formData.tags ?? []} onChange={(tags) => form.onChange("tags", tags)} /> : null;
}

function Field({ caseId, className, tags, onChange }: { caseId?: Id<"cases">; className?: string; tags: string[]; onChange: (tags: string[]) => void }) {
  const offered = useGroupNames(caseId);
  return (
    <div className={className}>
      <GroupPicker
        label="Groups"
        groups={tags}
        offered={offered}
        addOnBlur
        onAdd={(name) => (tags.some((t) => groupKey(t) === groupKey(name)) ? undefined : onChange([...tags, name]))}
        onRemove={(name) => onChange(tags.filter((t) => t !== name))}
      />
    </div>
  );
}

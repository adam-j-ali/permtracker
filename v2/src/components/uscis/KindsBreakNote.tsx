import { IntentLink } from "@/components/ui/intent-link";

import { keepWhole } from "@/components/ui/keep-whole";
import { NoteBanner } from "@/components/ui/note";
import { HUMANITARIAN_NAME, HUMANITARIAN_PATH, I485_KINDS_NOTE, mixesKinds } from "@/lib/i485Kinds";

/** The note beside I-485 filing months from the break on; nothing for another form or an earlier month. */
export function KindsBreakNote({ form, month, className }: { form: string; month?: string; className?: string }) {
  if (!mixesKinds(form, month)) return null;
  return (
    <NoteBanner alert className={className}>
      <p>{keepWhole(I485_KINDS_NOTE)}</p>{" "}
      <IntentLink href={HUMANITARIAN_PATH} className="link inline-flex min-h-11 items-center font-semibold">
        {HUMANITARIAN_NAME}
      </IntentLink>
    </NoteBanner>
  );
}

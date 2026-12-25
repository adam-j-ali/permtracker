import { KeepWhole } from "@/components/ui/keep-whole";
import { paceSentence, paceTitle, type FormPace } from "@/lib/formPace";

/** At the top of a form's page while USCIS has stopped or slowed on it, and for two weeks after it starts again. */
export function PaceNote({ form, pace, className = "" }: { form: string; pace: FormPace; className?: string }) {
  return (
    <section aria-labelledby="pace-note" className={`max-w-3xl border-2 border-foreground bg-card p-4 sm:p-5 ${className}`}>
      <h2 id="pace-note" className="text-lg font-bold leading-snug">
        <KeepWhole>{paceTitle(form, pace)}</KeepWhole>
      </h2>{" "}
      <p className="mt-1 text-base leading-relaxed">
        <KeepWhole>{paceSentence(form, pace)}</KeepWhole>
      </p>
    </section>
  );
}

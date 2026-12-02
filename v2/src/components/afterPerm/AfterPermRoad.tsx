import { CheckIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { AFTER_PERM_STEPS, type AfterPermStep } from "@/lib/afterPerm";
import { cn } from "@/lib/utils";

/**
 * The road past PERM as one track: PERM done (the lime mark is the reader), then the I-140, the visa bulletin, the
 * I-485 or the consulate (the one fork, side by side), and the card. Each station opens its section below.
 *
 * An ordered list drawn as a line, so a screen reader hears the steps in order; across the page from 768px, down the
 * left edge on a phone. No motion.
 */
export function AfterPermRoad({ className }: { className?: string }) {
  const [i140, bulletin, i485, consulate, card] = AFTER_PERM_STEPS as [AfterPermStep, AfterPermStep, AfterPermStep, AfterPermStep, AfterPermStep];
  return (
    <figure className={cn("relative", className)}>
      <figcaption className="sr-only"><KeepWhole>{"The steps after PERM, in order: the I-140, the visa bulletin, the I-485 or a consulate, then the green card."}</KeepWhole></figcaption>
      {/* The track: one ink line behind the stations, across on a wide screen, down on a phone. */}
      <div aria-hidden="true" className="absolute bottom-6 left-[11px] top-6 w-[2px] bg-foreground md:bottom-auto md:left-6 md:right-6 md:top-[11px] md:h-[2px] md:w-auto" />
      <ol className="relative grid gap-5 md:grid-cols-[minmax(0,0.8fr)_repeat(2,minmax(0,1fr))_minmax(0,1.25fr)_minmax(0,1fr)] md:gap-4">
        <li className="flex gap-3 md:block">
          <span aria-hidden="true" className="relative z-[1] grid size-6 shrink-0 place-items-center border-2 border-black bg-primary text-black">
            <CheckIcon weight="bold" className="size-3.5" />
          </span>{" "}
          <span className="md:mt-3 md:block">
            <span className="block font-heading text-base font-bold">PERM</span>{" "}
            <span className="block text-sm text-soft">Certified: you&apos;re here</span>
          </span>
        </li>{" "}
        <Station step={i140} />{" "}
        <Station step={bulletin} />{" "}
        {/* The fork: the same step taken one of two ways. */}
        <li className="flex gap-3 md:block">
          <StepNumber n={i485.n} />{" "}
          <div className="md:mt-3">
            <p className="font-heading text-base font-bold">One of two ways</p>{" "}
            <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-1 xl:grid-cols-2">
              {[i485, consulate].map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="flex min-h-11 flex-col justify-center bg-tint px-3 py-2 hover:bg-muted">
                    <span className="text-sm text-soft">{s.where}</span>{" "}
                    <span className="link font-bold">
                      <KeepWhole>{s.name}</KeepWhole>
                    </span>
                  </a>{" "}
                </li>
              ))}
            </ul>
          </div>
        </li>{" "}
        <Station step={card} />
      </ol>
    </figure>
  );
}

function StepNumber({ n }: { n: number }) {
  return (
    <span aria-hidden="true" className="relative z-[1] grid size-6 shrink-0 place-items-center bg-foreground font-mono text-sm font-bold text-background">
      {n}
    </span>
  );
}

/** One station: its number on the road, its name as a link to its section, and what happens there. */
function Station({ step }: { step: AfterPermStep }) {
  return (
    <li className="flex gap-3 md:block">
      <StepNumber n={step.n} />{" "}
      <span className="md:mt-3 md:block">
        <a href={`#${step.id}`} className="link inline-flex min-h-11 items-center font-heading text-base font-bold">
          <span className="sr-only">Step {step.n}: </span>
          <KeepWhole>{step.name}</KeepWhole>
        </a>{" "}
        <span className="block text-sm leading-snug text-soft">{keepWhole(step.short)}</span>
      </span>
    </li>
  );
}

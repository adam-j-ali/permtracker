import { BellRingingIcon, PuzzlePieceIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { CHROME_STORE_URL } from "@/lib/extensionStore";
import { cn } from "@/lib/utils";

/** Lime for the one thing to do now, ink for what follows it. */
const STEPS = [
  {
    icon: PuzzlePieceIcon,
    title: "Add the PERM Tracker extension to Chrome",
    text: "The extension reads only what your own USCIS account page receives, and removes your name, A-Number and other details first.",
    tile: "bg-primary text-primary-foreground",
  },
  {
    icon: BellRingingIcon,
    title: "Open your USCIS account as you always do",
    text: "Each update lands on your case with what the code means.",
    tile: "bg-foreground text-background",
  },
] as const;

/**
 * The two steps that get a USCIS account read, shown only once the store lists the extension (CHROME_STORE_URL): until
 * then there's nothing to send anyone to.
 */
export default function ExtensionSteps() {
  if (!CHROME_STORE_URL) return null;
  return (
    <section aria-labelledby="extension-steps-h" className="border-2 border-foreground bg-tint p-5 sm:p-6">
      <h3 id="extension-steps-h" className="font-heading text-xl font-bold">
        Or let your account read itself
      </h3>{" "}
      <ol className="mt-4 space-y-4">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          return (
            <li key={s.title} className="flex gap-4">
              <span className={cn("flex size-12 shrink-0 flex-col items-center justify-center border-2 border-foreground", s.tile)}>
                <span className="font-mono text-sm font-bold leading-none">{i + 1}</span>{" "}
                <Icon aria-hidden="true" weight="bold" className="mt-0.5 size-5" />
              </span>{" "}
              <span className="min-w-0">
                <span className="block text-base font-semibold leading-snug">
                  <KeepWhole>{s.title}</KeepWhole>
                </span>{" "}
                <span className="mt-1 block text-base text-soft">
                  <KeepWhole>{s.text}</KeepWhole>
                </span>
              </span>
            </li>
          );
        })}
      </ol>{" "}
      <a href={CHROME_STORE_URL} target="_blank" rel="noopener" className={cn(buttonVariants({ size: "lg" }), "mt-5 min-h-11")}>
        Add to Chrome
      </a>
    </section>
  );
}

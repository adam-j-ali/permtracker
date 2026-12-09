import Link from "next/link";
import { BellRingingIcon, PuzzlePieceIcon, UserPlusIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

const STEPS = [
  { icon: UserPlusIcon, title: "Make a free account", text: "Your road, your numbers and your alerts in one place, free." },
  { icon: PuzzlePieceIcon, title: "Add the PERM Tracker extension to Chrome", text: "It reads only what your own USCIS account page receives, and removes your name, A-Number and other details first." },
  { icon: BellRingingIcon, title: "Open your USCIS account as you always do", text: "Each update lands on your road with what its code means, the quiet ones too, and we tell you when one comes." },
] as const;

/**
 * The reader page's first part: the way to have your USCIS account read for you (an account and the extension), before
 * the paste that needs neither. The steps are a sequence, so they're numbered.
 */
export function AccountReaderInvite() {
  return (
    <section aria-labelledby="reader-invite-h" className="object mt-8 max-w-4xl p-5 sm:p-7">
      <h2 id="reader-invite-h" className="font-heading text-2xl font-bold">
        Let your account read it for you
      </h2>{" "}
      <ol className="mt-5 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-3">
        {STEPS.map((s, i) => {
          const Icon = s.icon;
          return (
            <li key={s.title} className="flex gap-3 md:flex-col">
              <span className="flex size-10 shrink-0 items-center justify-center border-2 border-foreground bg-card font-mono text-base font-bold">
                {i + 1}
              </span>{" "}
              <span className="min-w-0">
                <span className="flex items-center gap-2 font-semibold">
                  <Icon aria-hidden="true" weight="bold" className="size-5 shrink-0" />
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
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Link href="/signup?side=waiting" className={cn(buttonVariants({ size: "lg" }), "min-h-11")}>
          Make a free account
        </Link>{" "}
        <Link href="/login" className={cn(buttonVariants({ variant: "outline", size: "lg" }), "min-h-11")}>
          Sign in
        </Link>{" "}
        <Link href="/extension" className="link inline-flex min-h-11 items-center text-base">
          About the extension
        </Link>
      </div>{" "}
      <p className="mt-4 text-sm text-soft">No account? Paste what your USCIS account shows below, and it&apos;s read here in this browser.</p>
    </section>
  );
}

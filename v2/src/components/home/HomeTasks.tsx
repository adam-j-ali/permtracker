import { Fragment } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { BoldPicture } from "@/components/ui/bold-picture";
import type { BoldPictureName } from "@/lib/boldPictures";

/**
 * What people come for, right under the case box: six of the site's own pictures, each a way to one answer. The
 * names are the visitor's words for the thing ("My filing month"), and each opens a page or a part of this one.
 */
export const HOME_TASKS: readonly { href: string; name: string; picture: BoldPictureName }[] = [
  { href: "/#your-filing-month", name: "My filing month", picture: "month" },
  { href: "/perm-queue#wait", name: "How long a case takes", picture: "wait" },
  { href: "/tools/perm-timeline-calculator", name: "Estimate my date", picture: "date" },
  { href: "/perm-case-alerts", name: "Email me when my case moves", picture: "email" },
  { href: "/perm-employers", name: "Look up my employer", picture: "employer" },
  { href: "/after-perm", name: "The steps after PERM", picture: "after" },
];

export function HomeTasks({ className }: { className?: string }) {
  return (
    <nav aria-label="What people come for" className={className}>
      <ul className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-6 [&>*]:min-w-0">
        {HOME_TASKS.map((t) => (
          <Fragment key={t.href}>
            <li>
              <IntentLink
                href={t.href}
                className="group flex h-full flex-col border-2 border-foreground bg-card text-center hover:bg-tint"
              >
                <BoldPicture name={t.picture} className="border-b-2 border-foreground px-1 py-2 sm:px-3" />{" "}
                <span className="flex grow items-center justify-center text-balance px-2 py-3 font-heading text-[0.9375rem] font-bold leading-tight group-hover:underline sm:text-base">
                  {t.name}
                </span>
              </IntentLink>
            </li>{" "}
          </Fragment>
        ))}
      </ul>
    </nav>
  );
}

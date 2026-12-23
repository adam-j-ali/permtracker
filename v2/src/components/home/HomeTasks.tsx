import { Fragment } from "react";
import Link from "next/link";

import { SpotPicture } from "@/components/ui/spot-picture";
import type { SpotPictureName } from "@/lib/spotPictures";

/**
 * What people come for, right under the case box: six pictures from the site's own set, each a way to one answer. The
 * names are the visitor's words for the thing ("My filing month"), and each opens a page or a part of this one.
 */
export const HOME_TASKS: readonly { href: string; name: string; picture: SpotPictureName }[] = [
  { href: "/#your-filing-month", name: "My filing month", picture: "topic-deadlines" },
  { href: "/perm-queue#wait", name: "How long it takes", picture: "topic-queue" },
  { href: "/tools/perm-timeline-calculator", name: "Estimate my date", picture: "topic-start" },
  { href: "/perm-case-alerts", name: "Email me when it moves", picture: "empty-notifications" },
  { href: "/perm-employers", name: "Look up my employer", picture: "topic-employers" },
  { href: "/after-perm", name: "The steps after PERM", picture: "topic-green-card" },
];

export function HomeTasks({ className }: { className?: string }) {
  return (
    <nav aria-label="What people come for" className={className}>
      <ul className="grid grid-cols-3 gap-2 sm:gap-3 lg:grid-cols-6 [&>*]:min-w-0">
        {HOME_TASKS.map((t) => (
          <Fragment key={t.href}>
            <li>
              <Link
                href={t.href}
                className="group flex h-full flex-col items-center gap-1 border-2 border-foreground bg-card px-2 pb-3 pt-1 text-center hover:bg-tint sm:pb-4"
              >
                <SpotPicture name={t.picture} alt="" className="w-[4.5rem] sm:w-24" />{" "}
                <span className="text-balance font-heading text-[0.9375rem] font-bold leading-tight group-hover:underline sm:text-base">{t.name}</span>
              </Link>
            </li>{" "}
          </Fragment>
        ))}
      </ul>
    </nav>
  );
}

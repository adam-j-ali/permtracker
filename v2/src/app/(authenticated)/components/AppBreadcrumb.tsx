import Link from "next/link";
import { Fragment } from "react";
import { keepWhole } from "@/components/ui/keep-whole";

export interface AppBreadcrumbStep {
  href: string;
  label: string;
  /** The label names a client (a case's title): the privacy mask blurs it (src/lib/privacyMask.ts). */
  isPrivate?: boolean;
}

/**
 * The trail above a signed-in page's title: links back up, then where you
 * are. One thin line of plain links, the same on every case page. A label
 * that names a client is marked `isPrivate` (`currentIsPrivate` for where you
 * are), so the privacy mask blurs it.
 */
export function AppBreadcrumb({
  steps,
  current,
  currentIsPrivate = false,
}: {
  steps: AppBreadcrumbStep[];
  current: string;
  currentIsPrivate?: boolean;
}) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0 text-sm">
      <ol className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
        {steps.map((step) => (
          <Fragment key={step.href}>
            <li className="min-w-0">
              <Link href={step.href} className="link relative block after:absolute after:-inset-x-1 after:-inset-y-3" title={step.label} data-private={step.isPrivate || undefined}>
                <span className="block truncate">{keepWhole(step.label)}</span>
              </Link>
            </li>{" "}
            <li aria-hidden="true" className="text-muted-foreground">
              /
            </li>{" "}
          </Fragment>
        ))}
        <li aria-current="page" className="min-w-0 truncate text-muted-foreground" data-private={currentIsPrivate || undefined}>
          {current}
        </li>
      </ol>
    </nav>
  );
}

import { SiteImage } from "@/components/ui/site-image";
import { cn } from "@/lib/utils";

/**
 * O*NET's own "in-it" mark, which the National Center for O*NET Development offers to credit its data
 * (onetcenter.org/developer). It's the one source mark on the site's shared parts: the agencies' seals may not be
 * used without written permission, so those sources are named in words.
 */
export function OnetMark({ className }: { className?: string }) {
  return (
    <a
      href="https://www.onetcenter.org/database.html"
      target="_blank"
      rel="noopener noreferrer"
      className={cn("inline-flex min-h-11 items-center", className)}
    >
      <SiteImage src="/agency/onet-in-it.svg" alt="O*NET in-it (opens in a new tab)" width={87} height={40} className="h-10 w-auto" />
    </a>
  );
}

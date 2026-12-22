import { DownloadSimpleIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * A short table's Download CSV as a plain link that holds the file: its rows are already on the page, so nothing is
 * fetched and it works before any script runs. A long or filtered list downloads from its own route instead.
 */
export function CsvLink({ csv, filename, className }: { csv: string; filename: string; className?: string }) {
  return (
    <a
      download={filename}
      href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
      className={cn(buttonVariants({ variant: "outline" }), "min-h-11", className)}
    >
      <DownloadSimpleIcon aria-hidden="true" weight="bold" className="size-4" /> Download CSV
    </a>
  );
}

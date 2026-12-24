import { DownloadSimpleIcon } from '@phosphor-icons/react/ssr';
import type { DownloadLink } from '@/lib/cases/exportLink';

/** The file a finished change made, one press away. Its address can hold the words someone searched, so analytics never records it. */
export function ResultDownload({ link }: { link: DownloadLink }) {
  return (
    <a href={link.href} download className="ph-no-capture link inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-semibold" data-ph-no-capture>
      <DownloadSimpleIcon aria-hidden="true" weight="bold" className="h-4 w-4 shrink-0" /> {link.label}
    </a>
  );
}

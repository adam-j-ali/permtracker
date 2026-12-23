/** Where the assistant's case export downloads from (src/app/api/chat/export-cases/route.ts). */
export const EXPORT_CASES_PATH = '/api/chat/export-cases';

export interface DownloadLink {
  href: string;
  label: string;
}

/** The download a finished change offers, when it has one: only our own export's address, whatever else a result holds. */
export function downloadIn(result: unknown): DownloadLink | null {
  const d = (result as { download?: { href?: unknown; label?: unknown } } | null | undefined)?.download;
  if (typeof d?.href !== 'string' || typeof d.label !== 'string') return null;
  return d.href.startsWith(`${EXPORT_CASES_PATH}?`) ? { href: d.href, label: d.label } : null;
}

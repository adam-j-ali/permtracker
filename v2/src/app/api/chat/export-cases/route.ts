import { convexAuthNextjsToken } from '@convex-dev/auth/nextjs/server';
import { fetchQuery } from 'convex/nextjs';

import { api } from '@convex/_generated/api';
import { easternDay } from '@convex/lib/time';
import { caseListFilterArgs, parseURLFilters } from '@/app/(authenticated)/cases/cases-storage';
import { buildFullCasesCSV, buildFullCasesJSON, type FullCaseData } from '@/lib/export/caseExport';
import { captureError } from '@/lib/sentry';

export const dynamic = 'force-dynamic';

const PRIVATE = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const plain = (message: string, status: number) =>
  new Response(message, { status, headers: { ...PRIVATE, 'Content-Type': 'text/plain; charset=utf-8' } });

/**
 * GET /api/chat/export-cases?format=csv|json&<the case list's own filters>
 *
 * The signed-in person's cases as the file the case list's Export makes, for the download link the assistant gives.
 * The cases come from Convex with the person's own session, so the address holds only filters and opens nobody else's
 * cases. Never cached.
 */
export async function GET(request: Request): Promise<Response> {
  const token = await convexAuthNextjsToken();
  if (!token) return plain('Sign in to download your cases.', 401);
  const params = new URL(request.url).searchParams;
  const format = params.get('format') === 'json' ? 'json' : 'csv';
  try {
    const ids = await fetchQuery(api.cases.listFilteredIds, caseListFilterArgs(parseURLFilters(params)), { token });
    if (ids.length === 0) return plain('No cases match those filters now.', 404);
    const cases = (await fetchQuery(api.cases.listByIds, { ids }, { token })) as FullCaseData[];
    return new Response(format === 'json' ? buildFullCasesJSON(cases) : buildFullCasesCSV(cases), {
      headers: {
        ...PRIVATE,
        'Content-Type': format === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="perm-cases-${easternDay()}.${format}"`,
      },
    });
  } catch (error) {
    captureError(error, { operation: 'chat.exportCases' });
    return plain("The file couldn't be made just now. Try again in a minute.", 500);
  }
}

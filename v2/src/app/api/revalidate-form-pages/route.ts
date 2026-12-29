/**
 * Refresh the form pages whose edition line changed: USCIS posted a new edition, or the day came when it takes only the
 * newest one (scripts/ingest_uscis_news.py, `forms_to_refresh`). The call names forms as USCIS prints them; each is
 * looked up in the site's own list, so nothing here can be aimed at another page. One without a page (Form G-28, the fee
 * schedule) is skipped and named in the answer. The edition dates page lists every form, so each call refreshes it too.
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { secretMatches } from "@/lib/secretMatch";
import { softFail } from "@/lib/softRead";
import { FORM_PAGES } from "@/lib/uscisForms";

const MAX_FORMS = 100;

export async function POST(request: Request): Promise<NextResponse> {
  if (!(await secretMatches(request.headers.get("x-revalidate-secret"), process.env.REVALIDATE_SECRET))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(softFail("api/revalidate-form-pages/route.json", null));
  const forms = (body as { forms?: unknown } | null)?.forms;
  if (!Array.isArray(forms) || forms.length === 0 || forms.length > MAX_FORMS || forms.some((f) => typeof f !== "string" || f.length > 40)) {
    return NextResponse.json({ error: "Expected { forms: string[] }" }, { status: 400 });
  }
  const paths: string[] = [];
  const unknown: string[] = [];
  for (const form of new Set(forms as string[])) {
    const page = FORM_PAGES.find((p) => p.form === form);
    if (!page) {
      unknown.push(form);
      continue;
    }
    const path = `/uscis-processing-times/${page.slug}`;
    revalidatePath(path);
    paths.push(path);
  }
  revalidatePath("/uscis-form-editions");
  return NextResponse.json({ revalidated: paths, paths, unknown, now: Date.now() });
}

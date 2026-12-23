import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { breadcrumbSchema, trailNamesPage } from "@/lib/breadcrumbs";

/**
 * A page's BreadcrumbList, for the page whose name the breadcrumb bar can't give (an employer, a court, a consulate).
 * Where the bar's own trail already ends at the page it writes the list itself and this writes nothing, so a page
 * carries one list, built from the same trail the reader sees.
 */
export function CrumbData({ path, name }: { path: string; name: string }) {
  return trailNamesPage(path) ? null : <JsonLdScript schema={breadcrumbSchema(path, name)} />;
}

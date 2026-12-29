import { workPostHeading } from "@/lib/consular/describe";
import { countriesOf } from "@/lib/consular/postNamed";
import { getConsularIndex, getWorkPosts } from "@/lib/db/consularPosts";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { softFail } from "@/lib/softRead";
import { countryWaitHref, waitCountries } from "@/lib/visaWaitCountries";

// Daily, as the consulate pages themselves refresh.
export const revalidate = 86400;

/**
 * Every consulate with a page, for the site search (src/lib/search/consulateList.ts): each under its page's own
 * heading ("Mumbai: immigrant visas"), the busiest employment posts first, with the words people type, its country among them. Fetched only
 * when someone opens search, or opens a consular case's consulate list in the case form (ConsularPostField), which
 * reads each post page's address segment and name. A failed read answers 503, never an empty list: the palette then says consulates
 * couldn't load, where an empty list would say there are none. The consulates with work, student and visitor visas alone
 * come next, marked `work`, so a list of where a green card interview is held leaves them out, and then each country's
 * visa wait page.
 */
export async function GET(): Promise<Response> {
  try {
    const [{ posts }, work, waits] = await Promise.all([
      getConsularIndex(),
      getWorkPosts(),
      // The countries' wait pages: the list stands without them.
      getVisaWaits().catch(softFail("consulates.json.waits", null)),
    ]);
    const list = [...posts]
      .sort((a, b) => (b.employment ?? -1) - (a.employment ?? -1))
      .map((p) => ({
        label: `${p.name}: immigrant visas`,
        href: `/consular-posts/${p.slug}`,
        slug: p.slug,
        name: p.name,
        keywords: `${p.name} ${countriesOf(p.slug).join(" ")} consulate embassy post us visa interview nvc immigrant visa green card scheduling`,
      }));
    const workList = work.map((p) => ({
      label: workPostHeading(p.name),
      href: `/consular-posts/${p.slug}`,
      slug: p.slug,
      name: p.name,
      work: true,
      keywords: `${p.name} ${countriesOf(p.slug).join(" ")} consulate embassy post us visa interview stamping dropbox h1b h4 l1 f1 b1 b2 221g`,
    }));
    // No slug and no name: a country isn't a consulate, so the case form's picker leaves these out.
    const countryList = waitCountries(waits?.newest ?? []).map((c) => ({
      label: `${c.country} visa wait times`,
      href: countryWaitHref(c.country),
      keywords: `${c.country} ${c.posts.join(" ")} visa interview appointment wait time visitor student work b1 b2 f1 h1b l1 consulate embassy`,
    }));
    return Response.json([...list, ...workList, ...countryList], { headers: { "X-Robots-Tag": "noindex" } });
  } catch {
    return Response.json({ error: "The consulates couldn't be read." }, { status: 503, headers: { "X-Robots-Tag": "noindex" } });
  }
}

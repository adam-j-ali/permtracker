/**
 * next.config's redirects run the way Next runs them (its own matcher, first rule wins, any case), for tests. The
 * calling test mocks the build plugins the config is wrapped in.
 */
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { prepareDestination } from "next/dist/shared/lib/router/utils/prepare-destination";

type Redirect = { source: string; destination: string; permanent?: boolean };

async function redirects(): Promise<Redirect[]> {
  const config = (await import("../next.config")).default as { redirects: () => Promise<Redirect[]> };
  return config.redirects();
}

/** Where an address lands after one hop, as Next's router works it out (resolve-routes, "handle redirect"), or null. */
export async function land(address: string): Promise<{ to: string; permanent: boolean } | null> {
  const url = new URL(address, "https://permtracker.app");
  const query = Object.fromEntries(url.searchParams);
  for (const rule of await redirects()) {
    const match = getPathMatch(rule.source, {
      strict: true,
      removeUnnamedParams: true,
      sensitive: false,
      regexModifier: (re: string) => re.replace(/\^/, "^(?!\\/_next)").replace(/\$$/, "(?:\\/)?$"),
    });
    const params = match(url.pathname);
    if (!params) continue;
    const { parsedDestination } = prepareDestination({ appendParamsToQuery: false, destination: rule.destination, params, query });
    const search = new URLSearchParams(parsedDestination.query as Record<string, string>).toString();
    return { to: `${parsedDestination.pathname}${search ? `?${search}` : ""}${parsedDestination.hash ?? ""}`, permanent: rule.permanent === true };
  }
  return null;
}

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/**
 * A drawing that reads live data sits inside a guide, one `[slug]` page. Without the guide on the route for its
 * data, its drawing lags its data by up to the guide's daily window. Each data figure names the routes its readers'
 * data arrives through; every guide that uses one is refreshed by each of them: listed by address, or found by the
 * route each run through a part it names (`postsUsing`). The routes' own tests derive the parts from what each part
 * renders (test-utils/pageReads.ts); this table is a second, hand-kept reading of the same thing.
 */

const FIGURE_ROUTES: Record<string, Array<"sweep" | "dol" | "bulletin">> = {
  // the line (live census) and DOL's pace come with the sweep; DOL's published month with processing times
  QueueFigure: ["sweep", "dol"],
  // the RFI path document is written by the sweep (the measured clock by the nightly backtest)
  RfiFigure: ["sweep"],
  BulletinFigure: ["bulletin"],
  // the wage-request count is written by the wage-request pass, which calls the sweep route; DOL's month by processing times
  PwdQueueFigure: ["sweep", "dol"],
  // EB-2 and EB-3 side by side, from the newest bulletin (src/components/content)
  EbLinesNow: ["bulletin"],
  // every step's length now, from DOL's boards, which the sweep writes (src/components/content)
  JourneyNow: ["sweep"],
  // how well the dates have held: the nightly check runs after the full sweep, whose route the next pass calls
  EstimateChecksNow: ["sweep"],
};

async function lists() {
  const [{ SWEEP_PAGES, SWEEP_PARTS }, { DOL_PAGES, DOL_PARTS }, { BULLETIN_PAGES, BULLETIN_PARTS }, { postsUsing }] =
    await Promise.all([
      import("../revalidate-sweep/paths"),
      import("../revalidate-dol/paths"),
      import("../revalidate-bulletin/paths"),
      import("@/lib/content"),
    ]);
  return {
    sweep: [...SWEEP_PAGES, ...postsUsing(SWEEP_PARTS)],
    dol: [...DOL_PAGES, ...postsUsing(DOL_PARTS)],
    bulletin: [...BULLETIN_PAGES, ...postsUsing(BULLETIN_PARTS)],
  };
}

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

describe("guides with a data drawing are refreshed when that data moves", () => {
  it("every data drawing names its routes", () => {
    // An async component under src/components/figures reads data on the server.
    const files = walk(join(process.cwd(), "src", "components", "figures")).filter(
      (f) => /\.tsx$/.test(f) && !f.includes("__tests__"),
    );
    const servers = files.flatMap((f) =>
      [...readFileSync(f, "utf8").matchAll(/export async function (\w+Figure)\b/g)].map((m) => m[1]!),
    );
    expect(servers.length).toBeGreaterThan(2);
    expect(servers.filter((s) => !(s in FIGURE_ROUTES)), "a data figure with no routes named here").toEqual([]);
  });

  it("each guide using one is on each of its routes", async () => {
    const routes = await lists();
    const missing: string[] = [];
    let uses = 0;
    for (const kind of ["guides", "blog", "changelog"]) {
      const dir = join(process.cwd(), "content", kind);
      for (const name of readdirSync(dir).filter((n) => n.endsWith(".mdx"))) {
        const src = readFileSync(join(dir, name), "utf8");
        const path = `/${kind}/${name.replace(/\.mdx$/, "")}`;
        for (const [tag, need] of Object.entries(FIGURE_ROUTES)) {
          if (!new RegExp(`<${tag}\\b`).test(src)) continue;
          uses += 1;
          for (const r of need) if (!routes[r].includes(path)) missing.push(`${path} (${tag}) not on ${r}`);
        }
      }
    }
    expect(uses).toBeGreaterThan(2);
    expect(missing).toEqual([]);
  });
});

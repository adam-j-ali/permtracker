import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

/** The guards on the I-485 inventory refresh, and its list held to every page that prints the inventory. */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag: vi.fn() }));

const { POST } = await import("../route");
const { I485_PAGES, I485_PAGE_FAMILIES } = await import("../paths");

const SECRET = "test-secret-value";
const appDir = join(process.cwd(), "src", "app");
const contentDir = join(process.cwd(), "content");
const READS_INVENTORY = /\bgetI485(?:Cells|Options|Trend|Change|Position)\b|\bgetLineSnapshot\b|\bgetLineCounts\b/;

const post = (secret: string | null = SECRET) =>
  new Request("https://permtracker.app/api/revalidate-i485", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });

function walk(dir: string, name: (e: string) => boolean, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, name, out);
    else if (name(e)) out.push(p);
  }
  return out;
}
const routeOf = (file: string) =>
  "/" + file.slice(appDir.length + 1).replace(/\/page\.tsx$/, "").replace(/\([^)]*\)\/?/g, "").replace(/^\/+|\/+$/g, "");
const urlOf = (family: string) => family.replace(/\([^)]*\)\/?/g, "").replace(/\/+/g, "/");

beforeEach(() => {
  revalidatePath.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-i485", () => {
  it("refuses a missing, wrong or unset secret and expires nothing", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post())).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("expires every listed page, and every family as pages", async () => {
    expect((await POST(post())).status).toBe(200);
    for (const p of I485_PAGES) expect(revalidatePath).toHaveBeenCalledWith(p);
    for (const f of I485_PAGE_FAMILIES) expect(revalidatePath).toHaveBeenCalledWith(f, "page");
    expect(revalidatePath).toHaveBeenCalledTimes(I485_PAGES.length + I485_PAGE_FAMILIES.length);
  });

  it("each family is the file path of a real page", () => {
    for (const f of I485_PAGE_FAMILIES) expect(statSync(join(appDir, f, "page.tsx")).isFile()).toBe(true);
  });

  it("lists every page and article that prints the inventory, and nothing else", () => {
    const pages = walk(appDir, (e) => e === "page.tsx")
      .filter((f) => READS_INVENTORY.test(readFileSync(f, "utf8")))
      .map(routeOf);
    const articles = walk(contentDir, (e) => e.endsWith(".mdx"))
      .filter((f) => /<EbLinesNow\b/.test(readFileSync(f, "utf8")))
      .map((f) => "/" + f.slice(contentDir.length + 1).replace(/\.mdx$/, ""));
    expect(pages.length).toBeGreaterThan(0);
    expect([...I485_PAGES, ...I485_PAGE_FAMILIES.map(urlOf)].sort()).toEqual([...pages, ...articles].sort());
  });
});

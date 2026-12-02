import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * A public page's source as its tests read it: the page file, and when the page's body is a shared board component
 * (the PERM board's PermBoard, which its embed renders too, Dec 2026), that component's source after it. A test that
 * looks for what a page renders finds it wherever the page keeps its body.
 */
export function pageSource(file: string): string {
  const page = readFileSync(file, "utf8");
  const board = /import \{ (\w+Board) \} from "@\/(components\/board\/[^"]+)";/.exec(page);
  if (!board) return page;
  return `${page}\n${readFileSync(join(process.cwd(), "src", `${board[2]}.tsx`), "utf8")}`;
}

import { mkdtemp, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { devRead, devReadFolder, KEPT_MS } from "../devReadCache";

vi.mock("server-only", () => ({}));
const execute = vi.fn();
vi.mock("@libsql/client/http", () => ({ createClient: () => ({ execute }) }));

let folder = "";
const env = () => ({ NODE_ENV: "development", DEV_READ_CACHE: folder });
const reader = (rows: Record<string, unknown>[] = [{ n: 1 }]) => vi.fn(async () => rows);
const ask = (read: () => Promise<Record<string, unknown>[]>, args: unknown[] = ["x"], home = "main", e: Record<string, string | undefined> = env()) =>
  devRead(home, "SELECT n FROM t WHERE a = ?", args, read, e);

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "dev-reads-"));
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(folder, { recursive: true, force: true });
});

describe("a development server's kept reads", () => {
  it("keeps nothing without a folder, or anywhere but a development server", async () => {
    expect(devReadFolder({ NODE_ENV: "development" })).toBeNull();
    expect(devReadFolder({ NODE_ENV: "development", DEV_READ_CACHE: "in/the/tree" })).toBeNull();
    expect(devReadFolder({ NODE_ENV: "production", DEV_READ_CACHE: folder })).toBeNull();
    const read = reader();
    for (const e of [{ NODE_ENV: "development" }, { NODE_ENV: "production", DEV_READ_CACHE: folder }]) {
      await ask(read, ["x"], "main", e);
      await ask(read, ["x"], "main", e);
    }
    expect(read).toHaveBeenCalledTimes(4);
    expect(await readdir(folder)).toEqual([]);
  });

  it("answers the same question from the folder, in a file only its owner reads", async () => {
    const read = reader([{ n: 1, name: "A", none: null }]);
    await ask(read);
    expect(await ask(read)).toEqual([{ n: 1, name: "A", none: null }]);
    expect(read).toHaveBeenCalledTimes(1);
    const files = await readdir(folder);
    expect(files).toEqual([expect.stringMatching(/^[0-9a-f]{40}\.json$/)]);
    expect((await stat(join(folder, files[0]!))).mode & 0o777).toBe(0o600);
    await ask(read, ["y"]);
    await ask(read, ["x"], "lca");
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("reads again past six hours, and when the file can't be read", async () => {
    const read = reader();
    await ask(read);
    const file = join(folder, (await readdir(folder))[0]!);
    const old = new Date(Date.now() - KEPT_MS - 1000);
    await utimes(file, old, old);
    await ask(read);
    expect(read).toHaveBeenCalledTimes(2);
    await writeFile(file, "[{");
    expect(await ask(read)).toEqual([{ n: 1 }]);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it("never keeps a failed read", async () => {
    await expect(ask(() => Promise.reject(new Error("down")))).rejects.toThrow("down");
    expect(await readdir(folder)).toEqual([]);
    expect(await ask(reader())).toEqual([{ n: 1 }]);
  });

  it("never keeps an answer JSON would change", async () => {
    await ask(reader([{ n: BigInt(1) }]));
    await ask(reader([{ blob: new ArrayBuffer(2) }]), ["y"]);
    expect(await readdir(folder)).toEqual([]);
  });

  it("two askers at once make one read", async () => {
    const read = reader();
    expect(await Promise.all([ask(read), ask(read)])).toEqual([[{ n: 1 }], [{ n: 1 }]]);
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe("the database client", () => {
  const readTwice = async (mode: string) => {
    vi.resetModules();
    execute.mockReset();
    execute.mockResolvedValue({ rows: [{ n: 1 }], columns: ["n"], rowsAffected: 0 });
    vi.stubEnv("NODE_ENV", mode);
    vi.stubEnv("DEV_READ_CACHE", folder);
    vi.stubEnv("DATABASE_URL", "libsql://test");
    vi.stubEnv("DATABASE_AUTH_TOKEN", "t");
    const { rows } = await import("../client");
    expect([await rows("SELECT 1 AS n"), await rows("SELECT 1 AS n")]).toEqual([[{ n: 1 }], [{ n: 1 }]]);
    return execute.mock.calls.length;
  };

  it("uses them on a development server and never in production", async () => {
    expect(await readTwice("production")).toBe(2);
    expect(await readdir(folder)).toEqual([]);
    expect(await readTwice("development")).toBe(1);
  });
});

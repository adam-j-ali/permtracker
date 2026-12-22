import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";

import { checkedAddresses, pinnedPost } from "../pinnedPost";

let server: http.Server | null = null;
afterEach(() => server?.close());

/** A server on this machine standing in for the public address the check approved. */
async function listening(handler: http.RequestListener): Promise<number> {
  server = http.createServer(handler);
  await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
  return (server.address() as AddressInfo).port;
}

const send = (url: string, addresses: { address: string; family: number }[], timeoutMs = 2_000) =>
  pinnedPost({ url, headers: { "content-type": "application/json", "webhook-id": "msg_1" }, body: '{"a":"é"}', addresses, timeoutMs }, http.request);

describe("a webhook goes to the address that was checked", () => {
  it("connects to the checked address and never asks for the name again", async () => {
    let got: { host?: string; id?: string | string[]; body: string } = { body: "" };
    const port = await listening((req, res) => {
      const parts: Buffer[] = [];
      req.on("data", (c: Buffer) => parts.push(c));
      req.on("end", () => {
        got = { host: req.headers.host, id: req.headers["webhook-id"], body: Buffer.concat(parts).toString("utf8") };
        res.writeHead(204).end();
      });
    });
    // The name resolves nowhere: reaching the server proves the connection used the address it was handed.
    const r = await send(`http://rebind.invalid:${port}/hook?x=1`, [{ address: "127.0.0.1", family: 4 }]);
    expect(r).toEqual({ statusCode: 204 });
    expect(got).toEqual({ host: `rebind.invalid:${port}`, id: "msg_1", body: '{"a":"é"}' });
  });

  it("returns a redirect as the answer and never follows it", async () => {
    let asked = 0;
    const port = await listening((_req, res) => {
      asked++;
      res.writeHead(302, { location: "http://127.0.0.1/" }).end();
    });
    expect(await send(`http://hooks.invalid:${port}/`, [{ address: "127.0.0.1", family: 4 }])).toEqual({ statusCode: 302 });
    expect(asked).toBe(1);
  });

  it("drops an answer's body unread, however long it is", async () => {
    let closed: () => void = () => {};
    const dropped = new Promise<void>((r) => (closed = r));
    const port = await listening((_req, res) => {
      res.writeHead(200);
      const more = setInterval(() => res.write("x".repeat(1024)), 5);
      res.on("close", () => {
        clearInterval(more);
        closed();
      });
    });
    expect(await send(`http://long.invalid:${port}/`, [{ address: "127.0.0.1", family: 4 }])).toEqual({ statusCode: 200 });
    await dropped;
  });

  it("says when an endpoint took too long, and when it couldn't be reached", async () => {
    const port = await listening(() => {});
    expect(await send(`http://slow.invalid:${port}/`, [{ address: "127.0.0.1", family: 4 }], 100)).toEqual({ error: "timeout" });
    server!.closeAllConnections();
    server!.close();
    expect(await send(`http://gone.invalid:${port}/`, [{ address: "127.0.0.1", family: 4 }])).toEqual({ error: "unreachable" });
  });
});

describe("the addresses a name may be sent to", () => {
  it("refuses a name when any of its addresses is private, and one that answers nothing", async () => {
    const of = (...a: string[]) => checkedAddresses("x.example.com", async () => a.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })));
    expect((await of("93.184.216.34", "10.0.0.1")).ok).toBe(false);
    expect((await of("169.254.169.254")).ok).toBe(false);
    expect((await of()).ok).toBe(false);
    expect(await of("2606:2800:220:1::1", "93.184.216.34")).toEqual({
      ok: true,
      addresses: [{ address: "2606:2800:220:1::1", family: 6 }, { address: "93.184.216.34", family: 4 }],
    });
  });
});

import { describe, expect, it } from "vitest";

import { API_BASE } from "../addresses";
import { ENDPOINTS } from "../openapi";
import { postmanCollection } from "../postman";

const collection = postmanCollection();
const requests = collection.item.flatMap((folder) => folder.item);
const named = (method: string, path: readonly string[]) => `${method} /${path.join("/").replace(/:(\w+)/g, "{$1}")}`;

describe("the Postman collection", () => {
  it("holds every documented endpoint, once", () => {
    const held = requests.map((r) => named(r.request.method, r.request.url.path)).sort();
    expect(held).toEqual(ENDPOINTS.map((e) => `${e.method ?? "GET"} ${e.path}`).sort());
  });

  it("keeps the key in a variable that ships empty, and sends none where none is needed", () => {
    expect(collection.variable).toEqual([
      { key: "baseUrl", value: API_BASE },
      { key: "apiKey", value: "" },
    ]);
    expect(JSON.stringify(collection)).not.toMatch(/pt_(live|test)_[A-Za-z0-9]{8}/);
    expect(requests.filter((r) => r.request.auth?.type === "noauth")).toHaveLength(ENDPOINTS.filter((e) => e.keyless).length);
  });

  it("fills every address from the description's own examples", () => {
    for (const r of requests) {
      for (const v of r.request.url.variable ?? []) expect(v.value, `${r.name} ${v.key}`).not.toBe("");
      expect(r.request.url.raw.startsWith("{{baseUrl}}/")).toBe(true);
    }
  });
});

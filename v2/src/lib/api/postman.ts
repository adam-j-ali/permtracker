/**
 * The Postman collection (schema v2.1) of the /v1 API, built from ENDPOINTS, the same list the OpenAPI document
 * comes from, so it can't fall behind it. The key is a collection variable, left empty, and every example value
 * is the description's own made-up one.
 */
import { API_BASE, DEVELOPERS_URL } from "./addresses";
import { API_VERSION, ENDPOINTS, TAGS, type EndpointDoc } from "./openapi";

function request(e: EndpointDoc) {
  // The endpoint's example call says which optional parameters are switched on, and with what value.
  const example = new URL(`${API_BASE}${e.example}`);
  const asked = example.pathname.slice(new URL(API_BASE).pathname.length).split("/").filter(Boolean);
  const segments = e.path.split("/").filter(Boolean);
  const path = segments.map((s) => s.replace(/^\{(.+)\}$/, ":$1"));
  const variable = segments.flatMap((s, i) => {
    const name = /^\{(.+)\}$/.exec(s)?.[1];
    if (!name) return [];
    const doc = e.params?.find((p) => p.in === "path" && p.name === name);
    return [{ key: name, value: decodeURIComponent(asked[i] ?? String(doc?.example ?? "")), description: doc?.description }];
  });
  const query = (e.params ?? [])
    .filter((p) => p.in === "query")
    .map((p) => {
      const value = example.searchParams.get(p.name);
      return {
        key: p.name,
        value: value ?? String(p.example),
        description: p.description,
        ...(value === null && !p.required ? { disabled: true } : {}),
      };
    });
  const on = query.filter((q) => !q.disabled).map((q) => `${q.key}=${encodeURIComponent(q.value)}`);
  return {
    name: e.summary,
    request: {
      method: e.method ?? "GET",
      description: e.description,
      ...(e.keyless ? { auth: { type: "noauth" } } : {}),
      url: {
        raw: `{{baseUrl}}/${path.join("/")}${on.length ? `?${on.join("&")}` : ""}`,
        host: ["{{baseUrl}}"],
        path,
        ...(query.length ? { query } : {}),
        ...(variable.length ? { variable } : {}),
      },
      ...(e.body
        ? {
            header: [{ key: "Content-Type", value: "application/json" }],
            body: { mode: "raw", raw: JSON.stringify(e.body.example, null, 2), options: { raw: { language: "json" } } },
          }
        : {}),
    },
  };
}

export function postmanCollection() {
  return {
    info: {
      name: "PERM Tracker API",
      description: `Version ${API_VERSION}. Set the apiKey variable to your key (pt_test_ answers fixed sample data). Docs: ${DEVELOPERS_URL}`,
      schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
    },
    auth: { type: "bearer", bearer: [{ key: "token", value: "{{apiKey}}", type: "string" }] },
    variable: [
      { key: "baseUrl", value: API_BASE },
      { key: "apiKey", value: "" },
    ],
    item: TAGS.map((t) => ({ name: t.name, item: ENDPOINTS.filter((e) => e.tag === t.name).map(request) })).filter((f) => f.item.length > 0),
  };
}

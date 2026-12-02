import { Fragment, isValidElement, type ReactNode } from "react";

/**
 * An SVG element tree (a Phosphor icon from `@phosphor-icons/react/ssr`) as markup, without `react-dom/server`.
 *
 * Next refuses `react-dom/server` in a module an App Router route imports (the share cards' opengraph-image routes
 * draw an icon as an <img> of its SVG, since Satori draws an img more faithfully than a React icon). The icons are
 * plain trees: forwardRef components, function components, fragments and SVG tags with string attributes, so this
 * walks them the way the server renderer would. `svgMarkup.test.ts` holds it equal to `renderToStaticMarkup`.
 */

const FORWARD_REF = Symbol.for("react.forward_ref");
const MEMO = Symbol.for("react.memo");

/** React's camelCase SVG props whose markup names differ (the rest are written as given). */
const ATTR_NAMES: Record<string, string> = {
  className: "class",
  clipPath: "clip-path",
  clipRule: "clip-rule",
  fillOpacity: "fill-opacity",
  fillRule: "fill-rule",
  strokeDasharray: "stroke-dasharray",
  strokeLinecap: "stroke-linecap",
  strokeLinejoin: "stroke-linejoin",
  strokeMiterlimit: "stroke-miterlimit",
  strokeOpacity: "stroke-opacity",
  strokeWidth: "stroke-width",
};

const escapeText = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s: string) => escapeText(s).replace(/"/g, "&quot;");

type AnyProps = Record<string, unknown> & { children?: ReactNode };
/** A forwardRef or memo wrapper, as React builds it. */
type Exotic = { $$typeof?: symbol; render?: (p: AnyProps, ref: null) => ReactNode; type?: unknown };

function renderType(type: unknown, props: AnyProps): string {
  if (type === Fragment) return svgMarkup(props.children);
  if (typeof type === "string") {
    const attrs = Object.entries(props)
      .filter(([k, v]) => k !== "children" && k !== "ref" && k !== "key" && v !== undefined && v !== null && v !== false)
      .map(([k, v]) => ` ${ATTR_NAMES[k] ?? k}="${escapeAttr(v === true ? "" : String(v))}"`)
      .join("");
    return `<${type}${attrs}>${svgMarkup(props.children)}</${type}>`;
  }
  if (typeof type === "function") return svgMarkup((type as (p: AnyProps) => ReactNode)(props));
  const c = type as Exotic | null;
  if (c && c.$$typeof === FORWARD_REF && typeof c.render === "function") return svgMarkup(c.render(props, null));
  if (c && c.$$typeof === MEMO) return renderType(c.type, props);
  throw new Error("svgMarkup: an element it can't draw (only SVG tags, fragments and plain components)");
}

export function svgMarkup(node: ReactNode): string {
  if (node === null || node === undefined || typeof node === "boolean") return "";
  if (typeof node === "string") return escapeText(node);
  if (typeof node === "number" || typeof node === "bigint") return String(node);
  if (Array.isArray(node)) return node.map(svgMarkup).join("");
  if (isValidElement(node)) return renderType(node.type, (node.props ?? {}) as AnyProps);
  throw new Error("svgMarkup: a node it can't draw");
}

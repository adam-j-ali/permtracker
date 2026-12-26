/**
 * What touch_walk.mjs reads inside a page. `install` runs in the browser and leaves its readers on `window.__touch`.
 * Each reader measures what is painted: a box is cut to every ancestor that clips it, and whether one thing hides
 * another is asked of the browser (elementsFromPoint), never worked out from z-index.
 */
export function install() {
  if (window.__touch) return;
  const style = (el) => getComputedStyle(el);
  const cut = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });
  const wide = (r) => r.right - r.left;
  const tall = (r) => r.bottom - r.top;
  const plain = (r) => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom });
  const EVERYWHERE = { left: -1e6, top: -1e6, right: 1e6, bottom: 1e6 };
  const vw = () => document.documentElement.clientWidth;
  const vh = () => window.innerHeight;

  /** The box an element's paint is cut to by the ancestors that clip it; an absolute part escapes a plain one. */
  function clipOf(el, seen = new Map()) {
    if (!el || el === document.body || el === document.documentElement) return EVERYWHERE;
    if (seen.has(el)) return seen.get(el);
    const at = style(el).position;
    let box = EVERYWHERE;
    let away = at === "absolute" ? "absolute" : at === "fixed" ? "fixed" : "";
    for (let up = el.parentElement; up && up !== document.body && up !== document.documentElement; up = up.parentElement) {
      const s = style(up);
      const holds = s.transform !== "none" || s.filter !== "none" || s.contain.includes("paint");
      if (away === "absolute" && s.position === "static" && !holds) continue;
      if (away === "fixed" && !holds) continue;
      away = s.position === "absolute" ? "absolute" : s.position === "fixed" ? "fixed" : "";
      const x = s.overflowX !== "visible";
      const y = s.overflowY !== "visible";
      if (!x && !y && s.clipPath === "none") continue;
      // An inline SVG clips to its own box only when it says so; HTML's rule for the outermost one is hidden.
      const r = up.getBoundingClientRect();
      const left = r.left + up.clientLeft;
      const top = r.top + up.clientTop;
      const right = up instanceof SVGElement ? r.right : left + up.clientWidth;
      const bottom = up instanceof SVGElement ? r.bottom : top + up.clientHeight;
      box = cut(box, { left: x ? left : -1e6, top: y ? top : -1e6, right: x ? right : 1e6, bottom: y ? bottom : 1e6 });
    }
    seen.set(el, box);
    return box;
  }

  const shown = (el) => el.checkVisibility?.({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true }) ?? true;
  const alpha = (colour) => {
    if (!colour || colour === "transparent") return 0;
    const m = colour.match(/[/,]\s*([\d.]+%?)\s*\)$/);
    if (colour.startsWith("rgba") || colour.includes("/")) return m ? (m[1].endsWith("%") ? parseFloat(m[1]) / 100 : parseFloat(m[1])) : 1;
    return 1;
  };
  /** Whether an element's own paint hides what's under it. */
  function solid(el) {
    if (el instanceof HTMLImageElement || el instanceof HTMLCanvasElement || el instanceof HTMLVideoElement) return true;
    const s = style(el);
    if (parseFloat(s.opacity) < 0.85) return false;
    if (el instanceof SVGElement && !(el instanceof SVGSVGElement)) {
      return !/^(text|tspan|g|line|polyline)$/.test(el.tagName) && s.fill !== "none" && alpha(s.fill) * parseFloat(s.fillOpacity) > 0.85;
    }
    return alpha(s.backgroundColor) > 0.85 || s.backgroundImage !== "none";
  }

  /** Everything is asked of elementsFromPoint, which leaves out what a pointer passes through, so that's lifted while it's read. */
  function asked(read) {
    const s = document.createElement("style");
    s.textContent = "*{pointer-events:auto!important}";
    document.head.append(s);
    try {
      return read();
    } finally {
      s.remove();
    }
  }

  const words = (t) => (t || "").replace(/\s+/g, " ").trim();
  function where(el) {
    const parts = [];
    for (let at = el; at && at !== document.body && parts.length < 4; at = at.parentElement) {
      const named = at.id && !/[:«_]/.test(at.id) ? `#${at.id}` : at.getAttribute("aria-label") ? `[${at.getAttribute("aria-label").slice(0, 40)}]` : "";
      const cls = String(at.className?.baseVal ?? at.className ?? "").split(/\s+/).filter((c) => /^[a-z][a-z-]*$/i.test(c)).slice(0, 2).join(".");
      parts.unshift(`${at.tagName.toLowerCase()}${named}${cls ? `.${cls}` : ""}`);
      if (named) break;
    }
    const head = nearestHeading(el);
    return `${parts.join(" > ")}${head ? ` (under "${head}")` : ""}`;
  }
  function nearestHeading(el) {
    for (let up = el; up && up !== document.body; up = up.parentElement) {
      const h = up.querySelector?.("h1, h2, h3, summary, caption");
      if (h) return words(h.textContent).slice(0, 50);
    }
    return "";
  }

  /** Each line of painted text: its letters' own box, not the line's height. */
  function lines(root = document.body) {
    const seen = new Map();
    const out = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const ok = new Map();
    for (let node = walk.nextNode(); node; node = walk.nextNode()) {
      if (!node.textContent.trim()) continue;
      const el = node.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TITLE|OPTION|TEMPLATE)$/i.test(el.tagName)) continue;
      if (!ok.has(el)) ok.set(el, shown(el));
      if (!ok.get(el)) continue;
      const clip = cut(clipOf(el, seen), selfClip(el));
      range.selectNodeContents(node);
      const fs = parseFloat(style(el).fontSize);
      for (const r of range.getClientRects()) {
        const letters = Math.min(fs, r.height) * 0.62;
        const mid = (r.top + r.bottom) / 2;
        const box = cut({ left: r.left + 1, right: r.right - 1, top: mid - letters / 2, bottom: mid + letters / 2 }, clip);
        if (wide(box) >= 3 && tall(box) >= 3) out.push({ node, el, box });
      }
    }
    return out;
  }
  /** Text is also cut by its own element (a truncated line, a reader-only label). */
  function selfClip(el) {
    const s = style(el);
    if (s.clip !== "auto" && s.position === "absolute") return { left: 0, top: 0, right: 0, bottom: 0 };
    if ((s.overflowX === "visible" && s.overflowY === "visible") || s.display === "inline") return EVERYWHERE;
    return plain(el.getBoundingClientRect());
  }

  const over = (a, b) => {
    const c = cut(a, b);
    return wide(c) >= 3 && tall(c) >= 3 ? c : null;
  };

  /** Every pair of texts printed over each other that a reader can see at once. `root` narrows it to one box. */
  function overlaps(root = document.body, most = 12) {
    const all = lines(root).sort((a, b) => a.box.top - b.box.top);
    const pairs = [];
    const taken = new Set();
    let live = [];
    for (const t of all) {
      live = live.filter((o) => o.box.bottom > t.box.top + 2);
      for (const o of live) {
        if (o.node === t.node || !over(o.box, t.box)) continue;
        const key = `${words(o.node.textContent)}|${words(t.node.textContent)}`;
        if (taken.has(key)) continue;
        taken.add(key);
        pairs.push([o, t]);
      }
      live.push(t);
      if (pairs.length > 300) break;
    }
    const home = window.scrollY;
    const found = asked(() => {
      const out = [];
      for (const [a, b] of pairs) {
        if (out.length >= most) break;
        const first = over(a.box, b.box);
        window.scrollTo({ top: home + (first.top + first.bottom) / 2 - vh() / 2, behavior: "instant" });
        const hit = bothSeen(a, b);
        if (hit) {
          const box = { left: Math.min(hit.a.left, hit.b.left), top: Math.min(hit.a.top, hit.b.top) + window.scrollY, right: Math.max(hit.a.right, hit.b.right), bottom: Math.max(hit.a.bottom, hit.b.bottom) + window.scrollY };
          out.push({ text: `"${words(a.node.textContent).slice(0, 40)}" over "${words(b.node.textContent).slice(0, 40)}"`, at: where(b.el), box });
        }
      }
      return out;
    });
    window.scrollTo({ top: home, behavior: "instant" });
    return found;
  }
  function bothSeen(a, b) {
    const boxes = (t) => lines(t.el).filter((l) => l.node === t.node).map((l) => l.box);
    for (const ra of boxes(a)) {
      for (const rb of boxes(b)) {
        const c = over(ra, rb);
        if (!c) continue;
        const x = (c.left + c.right) / 2;
        const y = (c.top + c.bottom) / 2;
        const stack = document.elementsFromPoint(x, y);
        const at = (t) => stack.findIndex((e) => e === t.el || t.el.contains(e));
        const ia = at(a);
        const ib = at(b);
        if (ia < 0 || ib < 0) continue;
        const low = ia > ib ? a : b;
        const lowAt = Math.max(ia, ib);
        // The lower text is hidden when anything over it that isn't its own box is solid.
        const hidden = stack.slice(0, lowAt).some((e) => !e.contains(low.el) && !low.el.contains(e) && solid(e));
        if (!hidden) return { a: ra, b: rb };
      }
    }
    return null;
  }

  /** Boxes that scroll sideways on the page now, and what's in each. */
  function scrollers(root = document.body) {
    return [...root.querySelectorAll("*")].filter((el) => {
      if (!(el instanceof HTMLElement) || el.scrollWidth <= el.clientWidth + 1 || el.clientWidth < 40) return false;
      const x = style(el).overflowX;
      return (x === "auto" || x === "scroll") && shown(el) && !/^(TEXTAREA|INPUT|SELECT)$/.test(el.tagName);
    });
  }
  function kindOf(el) {
    // A chart carries its figures in a table for screen readers; that one isn't what scrolls.
    const tables = [...el.querySelectorAll("table, [role=table], [role=grid]:not(.chart-tips)")].filter((t) => !t.closest(".sr-only"));
    if (el.closest("table") === null && tables.length) return "table";
    if (el.querySelector("pre, code") && !el.querySelector("[data-tip], [role=slider]")) return "code";
    if (el.querySelector("[data-tip], svg [role=slider], [role=slider]")) return "chart";
    if ([...el.querySelectorAll("svg")].some((s) => s.getBoundingClientRect().width > 160)) return "chart";
    return "row";
  }
  /** What a table shows and hides before anyone scrolls it: its columns whole, cut and out of sight. */
  function firstSight(el) {
    const box = el.getBoundingClientRect();
    const row = [...el.querySelectorAll("thead tr")].at(-1) ?? el.querySelector("tr");
    if (!row) return "";
    const state = { whole: [], cut: [], hidden: [] };
    for (const c of row.children) {
      const r = c.getBoundingClientRect();
      const name = words(c.textContent).slice(0, 24) || "(blank)";
      if (r.left >= box.right - 4 || r.right <= box.left + 4) state.hidden.push(name);
      else if (r.right > box.right + 2 || r.left < box.left - 2) state.cut.push(name);
      else state.whole.push(name);
    }
    return `whole: ${state.whole.join(", ") || "none"}; cut: ${state.cut.join(", ") || "none"}; hidden: ${state.hidden.join(", ") || "none"}`;
  }
  /** Pinned cells that let the ones sliding under them show through. */
  function seeThrough(el) {
    const bad = [];
    for (const c of el.querySelectorAll("th, td, [class*=sticky]")) {
      const s = style(c);
      if (s.position !== "sticky" || s.left === "auto" || !shown(c) || c.getBoundingClientRect().width < 4) continue;
      if (c.closest("[role=group][class*=chart]") && !words(c.textContent)) continue;
      // Alone in its row (a note held in view across a wide table), it has nothing to pass over it.
      const row = c.closest("tr");
      if (row && row.cells.length < 2) continue;
      if (!solid(c)) bad.push(`${c.tagName.toLowerCase()} "${words(c.textContent).slice(0, 24)}" background ${s.backgroundColor}`);
    }
    return bad;
  }
  /** Text a box cuts at its left or right edge before anyone scrolls it (a chart's key, its first label). */
  function cutText(el) {
    const box = el.getBoundingClientRect();
    const out = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      if (!n.textContent.trim() || !shown(n.parentElement) || n.parentElement.closest(".sr-only, table")) continue;
      range.selectNodeContents(n);
      for (const r of range.getClientRects()) {
        if (r.width > 2 && r.right > box.left && r.left < box.right && (r.left < box.left - 2 || r.right > box.right + 2)) out.push(words(n.textContent).slice(0, 30));
      }
    }
    return [...new Set(out)];
  }

  /** The charts a finger reads: boxes of marks, and the plots of line charts. */
  function charts(root = document.body) {
    const boxes = [...root.querySelectorAll(".chart-tips")].filter((el) => shown(el) && el.getBoundingClientRect().width > 20);
    const plots = [...root.querySelectorAll("svg [role=slider]")].filter((el) => shown(el) && el.getBoundingClientRect().width > 20);
    return { boxes, plots };
  }
  const marksOf = (box) => [...box.querySelectorAll("[data-tip]")].filter((el) => el.closest(".chart-tips") === box && shown(el));

  /** The pop-up on screen now: its element, or the group of SVG text a plot draws. */
  function tipNow(plot) {
    const tip = [...document.querySelectorAll(".chart-tip")].find((t) => shown(t) && t.getBoundingClientRect().width > 0);
    if (tip) return { el: tip, box: plain(tip.getBoundingClientRect()), text: words([...tip.querySelectorAll("span")].map((s) => s.textContent).join(" / ")) };
    const g = plot?.parentElement?.querySelector(":scope > g");
    if (g?.querySelector("text")) {
      const rect = g.querySelector("rect") ?? g;
      return { el: g, box: plain(rect.getBoundingClientRect()), text: words([...g.querySelectorAll("text")].map((t) => t.textContent).join(" / ")), svg: true };
    }
    return null;
  }
  /** What's wrong with the pop-up where it stands. */
  function tipFaults(plot, scope, mark) {
    const tip = tipNow(plot);
    if (!tip) return { text: null, faults: ["no pop-up"] };
    const faults = [];
    const { box } = tip;
    const said = words(mark?.getAttribute("data-tip")?.split("\n")[0]);
    // A year of days is a pixel or two each on a phone: the day beside it is as near as a finger gets.
    const narrow = mark && Math.min(tapBox(mark).getBoundingClientRect().width, tapBox(mark).getBoundingClientRect().height) < 6;
    if (said && !narrow && !tip.text.startsWith(said)) faults.push(`another mark's words: "${tip.text.slice(0, 30)}" for "${said.slice(0, 30)}"`);
    const past = [];
    if (box.left < -0.5) past.push("left");
    if (box.right > vw() + 0.5) past.push("right");
    if (box.top < -0.5) past.push("top");
    if (box.bottom > vh() + 0.5) past.push("bottom");
    if (past.length) faults.push(`off the screen: ${past.join(", ")}`);
    const clip = clipOf(tip.el);
    const seen = cut(box, clip);
    const lost = Math.round(Math.max(0, tall(box) - Math.max(0, tall(seen))));
    const lostX = Math.round(Math.max(0, wide(box) - Math.max(0, wide(seen))));
    if (lost > 1 || lostX > 1) faults.push(`cut by a box around it: ${lost} px of its height, ${lostX} px of its width`);
    // The browser's own word on it: the pop-up is what's on top at its corners and its middle.
    const under = asked(() => {
      // Inside its padding: a corner another part grazes hides no word.
      const xs = [box.left + 12, (box.left + box.right) / 2, box.right - 12];
      const ys = [box.top + 9, (box.top + box.bottom) / 2, box.bottom - 9];
      for (const y of ys) {
        for (const x of xs) {
          if (x < 0 || y < 0 || x > vw() || y > vh()) continue;
          const top = document.elementFromPoint(x, y);
          if (top && !tip.el.contains(top) && !(tip.svg && top === plot)) return where(top);
        }
      }
      return "";
    });
    if (under && !lost && !lostX) faults.push(`something is over it: ${under}`);
    if (!tip.svg) {
      const s = style(tip.el);
      const inner = { left: box.left + parseFloat(s.paddingLeft) - 1, right: box.right - parseFloat(s.paddingRight) + 1 };
      const range = document.createRange();
      for (const span of tip.el.querySelectorAll("span")) {
        range.selectNodeContents(span);
        for (const r of range.getClientRects()) if (r.right > inner.right + 1 || r.left < inner.left - 1) faults.push(`a line is wider than its box: "${words(span.textContent).slice(0, 40)}"`);
      }
    } else {
      const size = tip.el.querySelector("text").getBoundingClientRect().height;
      if (size < 13) faults.push(`its text is ${Math.round(size)} px tall`);
      for (const t of tip.el.querySelectorAll("text")) if (t.getBoundingClientRect().right > box.right + 1) faults.push(`a line is wider than its box: "${words(t.textContent).slice(0, 40)}"`);
    }
    // What a reader might press next: a control in the same part of the page, mostly under the pop-up.
    const covers = [];
    const part = scope?.closest("section, article, figure") ?? scope?.parentElement;
    for (const c of part?.querySelectorAll("a[href], button, select, input, summary") ?? []) {
      if (tip.el.contains(c) || !shown(c) || c.closest("[data-tip]")) continue;
      const r = c.getBoundingClientRect();
      const o = over(plain(r), box);
      if (o && (wide(o) * tall(o)) / Math.max(1, r.width * r.height) > 0.5) covers.push(words(c.textContent || c.getAttribute("aria-label")).slice(0, 30));
    }
    if (covers.length) faults.push(`it covers a control: ${covers.slice(0, 3).join(", ")}`);
    return { text: tip.text, faults, box: { ...box } };
  }

  /** Somewhere on a mark a finger can land: its middle, else the first place on it that's really it. */
  /** Where a mark takes a tap: a drawing's own column, never the wider box its dot or its ring makes. */
  const tapBox = (mark) => (mark.matches("g") && [...mark.children].findLast((c) => c.matches("rect"))) || mark;

  function spotOn(mark) {
    const r = cut(plain(tapBox(mark).getBoundingClientRect()), clipOf(mark));
    // A share too small to draw has no place to tap: the key beside it says its figure.
    if (Math.min(wide(r), tall(r)) > 0 && Math.min(wide(r), tall(r)) < 1) return { control: true };
    if (wide(r) <= 0 || tall(r) <= 0) return null;
    const own = (x, y) => {
      const top = document.elementFromPoint(x, y);
      // A link, a button or a fold's own line inside a mark keeps its own tap.
      return top !== null && !top.closest("a, button, summary, label, input, select") && (top.closest("[data-tip]") === mark || mark.contains(top));
    };
    const mid = { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 };
    if (own(mid.x, mid.y)) return { ...mid, own: true };
    for (const fx of [0.5, 0.2, 0.8]) for (const fy of [0.1, 0.3, 0.7, 0.9]) {
      const x = r.left + wide(r) * fx;
      const y = r.top + tall(r) * fy;
      if (own(x, y)) return { x, y, own: true };
    }
    // Its own chart's text or space over it: the chart decides which mark that means.
    const top = document.elementFromPoint(mid.x, mid.y);
    // Scrolled under a pinned column: the pinned cell is what a finger there means.
    for (let up = top; up && up !== document.body; up = up.parentElement) if (style(up).position === "sticky" && !up.contains(mark)) return { control: true };
    if (top && top.closest(".chart-tips") === mark.closest(".chart-tips") && !top.closest("a, button, summary")) return { ...mid, own: true };
    if (top && mark.contains(top.closest("a, button, summary, label")) || mark.closest("a, button, summary, label")) return { control: true };
    return { ...mid, own: false, over: where(document.elementFromPoint(mid.x, mid.y) ?? document.body) };
  }

  /** Times each touch from the finger landing to the frame that shows the pop-up's words. */
  const clock = { down: 0, shown: 0 };
  document.addEventListener("pointerdown", () => {
    clock.down = performance.now();
    clock.shown = 0;
    const was = tipNow(clock.plot)?.text ?? "";
    let left = 240;
    const look = () => {
      const now = tipNow(clock.plot)?.text ?? "";
      if (now && now !== was) clock.shown = performance.now();
      else if (left-- > 0) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }, true);

  /** No tap on a chart may leave the page while it's read; what the click landed on is kept. */
  const clicked = { link: "", inTip: false, held: false };
  window.addEventListener("click", (e) => {
    const a = e.target instanceof Element ? e.target.closest("a[href], button, summary") : null;
    if (!clicked.held || !a) return;
    if (a.closest(".chart-tip")) {
      // The pop-up has its own guard on the way down to the link: only a click that gets to the link counts.
      const reached = (at) => {
        clicked.link = words(a.textContent).slice(0, 40);
        clicked.inTip = true;
        at.preventDefault();
        at.stopImmediatePropagation();
      };
      a.addEventListener("click", reached, { once: true });
      setTimeout(() => a.removeEventListener("click", reached), 0);
      return;
    }
    clicked.link = words(a.textContent).slice(0, 40);
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);

  /** An open menu, dialog or list: does it run off the screen, and does a reader get to all of it? */
  function layerFaults(el) {
    const faults = [];
    const r = el.getBoundingClientRect();
    if (el.closest(".sr-only")) return faults;
    if (r.left < -1 || r.right > vw() + 1) faults.push(`runs ${Math.round(Math.max(-r.left, r.right - vw()))} px off the side`);
    const s = style(el);
    const fixed = (() => {
      for (let up = el; up; up = up.parentElement) if (style(up).position === "fixed") return true;
      return false;
    })();
    if (fixed && (r.top < -1 || r.bottom > vh() + 1)) {
      const holds = [...document.querySelectorAll("*")].some((up) => up.contains(el) && up !== document.documentElement && up !== document.body && /auto|scroll/.test(style(up).overflowY) && up.scrollHeight > up.clientHeight + 1);
      if (!holds && !/auto|scroll/.test(s.overflowY)) faults.push(`runs ${Math.round(Math.max(-r.top, r.bottom - vh()))} px off the ${r.top < -1 ? "top" : "bottom"}, with no way to scroll to it`);
    }
    return faults;
  }

  window.__touch = { overlaps, scrollers, kindOf, firstSight, seeThrough, cutText, charts, marksOf, tipFaults, tipNow, spotOn, clock, clicked, layerFaults, where, shown, words, held: {} };
}

"use client";

import { useRef, useCallback, useEffect, useState } from "react";
import { ArrowCounterClockwiseIcon as RotateCcw, ChecksIcon as CheckCheck, PrinterIcon } from "@phosphor-icons/react";
import { boxesIn, ChecklistTicks, countTicks, type Ticks } from "@/components/content/checklistTicks";
import { buttonVariants } from "@/components/ui/button";

/**
 * Generate a localStorage key from the checklist title.
 * Slugifies the title for a stable, URL-safe key.
 */
function storageKey(title: string): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `perm-checklist-${slug}`;
}

/** Keep the ticks in this browser, in the order the boxes stand. */
function persistState(container: HTMLDivElement, key: string): void {
  try {
    localStorage.setItem(key, JSON.stringify(boxesIn(container).map((box) => box.checked)));
  } catch {
    // Storage full: the ticks last until the page closes.
  }
}

/**
 * Counts, keeps and prints the ticks of the Markdown checklist inside it (rehypeTaskBoxes draws the boxes). A long one is
 * split into ChecklistGroups, each with its own picture and count.
 * - Check All / Clear buttons for bulk operations
 * - Progress counter shows checked/total
 * - State persists in localStorage keyed by checklist title
 * - Print reflects current checked state
 */
export default function PrintableChecklist({
  title = "PERM Checklist",
  children,
}: {
  title?: string;
  children: React.ReactNode;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const key = storageKey(title);
  const [ticks, setTicks] = useState<Ticks>({ done: 0, total: 0 });

  // On mount: put back the ticks this browser kept.
  useEffect(() => {
    const container = contentRef.current;
    if (!container) return;
    try {
      const saved: boolean[] = JSON.parse(localStorage.getItem(key) ?? "[]");
      boxesIn(container).forEach((box, i) => {
        box.checked = saved[i] ?? box.checked;
      });
    } catch {
      // Storage blocked or unreadable: the list starts as it was written.
    }
    setTicks(countTicks(container));
  }, [key]);

  /** After any tick: keep them all, and count again. */
  const keepTicks = useCallback(() => {
    if (!contentRef.current) return;
    persistState(contentRef.current, key);
    setTicks(countTicks(contentRef.current));
  }, [key]);

  const setAll = useCallback((checked: boolean) => {
    if (!contentRef.current) return;
    boxesIn(contentRef.current).forEach((box) => {
      box.checked = checked;
    });
    keepTicks();
  }, [keepTicks]);

  const handlePrint = useCallback(() => {
    const container = contentRef.current;
    if (!container) return;

    const printWindow = window.open("", "_blank", "width=800,height=600");
    if (!printWindow) return;

    // Sync .checked property to HTML attribute so cloneNode captures it
    boxesIn(container).forEach((cb) => {
      if (cb.checked) {
        cb.setAttribute("checked", "checked");
      } else {
        cb.removeAttribute("checked");
      }
    });

    const dateStr = new Date().toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });

    const doc = printWindow.document;

    doc.title = `${title} | PERM Tracker`;

    const style = doc.createElement("style");
    style.textContent = [
      "*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }",
      'body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 13px; line-height: 1.5; color: #1a1a1a; padding: 40px; max-width: 750px; margin: 0 auto; }',
      "header { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #1a1a1a; padding-bottom: 12px; margin-bottom: 24px; }",
      "header h1 { font-size: 18px; font-weight: 700; letter-spacing: -0.02em; }",
      ".brand { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; color: #666; }",
      ".content h2 { font-size: 15px; font-weight: 700; margin-top: 20px; margin-bottom: 8px; padding-bottom: 4px; border-bottom: 1px solid #ddd; }",
      ".content h3 { font-size: 13px; font-weight: 700; margin-top: 14px; margin-bottom: 6px; }",
      ".content h4 { font-size: 13px; font-weight: 600; margin-top: 10px; margin-bottom: 4px; }",
      ".content ul { list-style: none; padding-left: 4px; margin-bottom: 8px; }",
      ".content li { position: relative; padding-left: 24px; margin-bottom: 4px; line-height: 1.4; }",
      '.content li input[type="checkbox"] { position: absolute; left: 0; top: 3px; width: 14px; height: 14px; accent-color: #1a1a1a; }',
      ".content ol { padding-left: 24px; margin-bottom: 8px; }",
      ".content ol li { padding-left: 4px; margin-bottom: 4px; }",
      ".content p { margin-bottom: 8px; color: #333; }",
      ".content strong { font-weight: 700; }",
      '.content [class*="border-l-4"], .content [class*="not-prose"]:not(summary) { display: none; }',
      ".content summary { list-style: none; }",
      "footer { display: flex; justify-content: space-between; margin-top: 32px; padding-top: 12px; border-top: 1px solid #ddd; font-size: 10px; color: #999; }",
      "@media print { body { padding: 20px; } @page { margin: 0.6in; } }",
    ].join("\n");
    doc.head.appendChild(style);

    // Header
    const header = doc.createElement("header");
    const h1 = doc.createElement("h1");
    h1.textContent = title;
    const brandEl = doc.createElement("div");
    brandEl.className = "brand";
    brandEl.textContent = "PERM Tracker";
    header.appendChild(h1);
    header.appendChild(brandEl);
    doc.body.appendChild(header);

    // Content — deep clone from our own rendered React children (trusted)
    const content = doc.createElement("div");
    content.className = "content";
    const clonedNodes = container.cloneNode(true) as HTMLElement;
    // Paper shows every part open, without its picture or its count.
    clonedNodes.querySelectorAll("details").forEach((part) => part.setAttribute("open", ""));
    clonedNodes.querySelectorAll("summary img, [data-screen-only]").forEach((part) => part.remove());
    while (clonedNodes.firstChild) {
      content.appendChild(doc.adoptNode(clonedNodes.firstChild));
    }
    doc.body.appendChild(content);

    // Footer
    const footer = doc.createElement("footer");
    const site = doc.createElement("div");
    site.textContent = "permtracker.app";
    const dateEl = doc.createElement("div");
    dateEl.textContent = dateStr;
    footer.appendChild(site);
    footer.appendChild(dateEl);
    doc.body.appendChild(footer);

    printWindow.onafterprint = () => printWindow.close();
    printWindow.focus();
    printWindow.print();
  }, [title]);

  const allChecked = ticks.total > 0 && ticks.done === ticks.total;
  const noneChecked = ticks.done === 0;

  const btn = buttonVariants({ variant: "outline" });

  return (
    <section className="relative my-8">
      {/* Toolbar */}
      <div className="mb-4 flex items-center gap-2 flex-wrap">
        {/* Progress counter */}
        {ticks.total > 0 && (
          <span className="mr-auto font-mono text-sm text-muted-foreground">
            {ticks.done}/{ticks.total} done
          </span>
        )}

        <button
          type="button"
          onClick={() => setAll(true)}
          disabled={allChecked}
          className={btn}
        >
          <CheckCheck className="size-4" aria-hidden="true" />
          Check all
        </button>{" "}

        <button
          type="button"
          onClick={() => setAll(false)}
          disabled={noneChecked}
          className={btn}
        >
          <RotateCcw className="size-4" aria-hidden="true" />
          Clear
        </button>{" "}

        <button
          type="button"
          onClick={handlePrint}
          className={btn}
        >
          <PrinterIcon className="size-4" aria-hidden="true" />
          Print
        </button>
      </div>{" "}

      <ChecklistTicks.Provider value={ticks}>
        <div ref={contentRef} onChange={keepTicks}>
          {children}
        </div>
      </ChecklistTicks.Provider>
    </section>
  );
}

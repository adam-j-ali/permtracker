/** Something to copy, wrapped so it never scrolls the page sideways. */
export function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="mt-3 whitespace-pre-wrap [overflow-wrap:anywhere] bg-tint px-4 py-3 font-mono text-sm leading-relaxed border-2 border-border">
      <code>{children}</code>
    </pre>
  );
}

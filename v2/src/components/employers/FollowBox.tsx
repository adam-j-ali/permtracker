/** The box a jobs follow's form stands in, on an employer's page and on the sponsor finder. */
export function FollowBox({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <div id={id} className="mt-5 scroll-mt-28 border-2 border-border bg-card p-5 shadow-hard print:hidden sm:p-6">
      <h3 className="font-heading text-xl font-bold">{title}</h3>{" "}
      <div className="mt-2 max-w-2xl">{children}</div>
    </div>
  );
}

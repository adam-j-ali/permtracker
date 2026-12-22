import Link from "next/link";

/** What a silent update is, in one line, with the page that explains the codes. */
export function SilentUpdateLine({ className }: { className?: string }) {
  return (
    <p className={className}>
      A silent update is a new date or code in your USCIS account while the public status stays the same.{" "}
      <Link href="/guides/uscis-silent-updates" className="link inline-flex min-h-11 items-center font-bold">
        What silent updates mean
      </Link>
    </p>
  );
}

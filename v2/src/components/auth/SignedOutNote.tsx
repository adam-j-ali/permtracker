import { BoldPicture } from "@/components/ui/bold-picture";
import { signedOutText, type SignedOutReason } from "@/lib/auth/signedOut";
import type { BoldPictureName } from "@/lib/boldPictures";

const PICTURE: Record<SignedOutReason, BoldPictureName> = {
  idle: "wait",
  chosen: "safe",
  quiet: "safe",
  elsewhere: "safe",
  ended: "safe",
  deletion: "date",
  deleted: "safe",
};

/** Why the reader is on the sign-in page, in one sentence. */
export function SignedOutNote({ reason }: { reason: SignedOutReason }) {
  return (
    <div role="status" className="flex items-stretch border-2 border-foreground bg-card">
      <BoldPicture name={PICTURE[reason]} className="flex w-24 shrink-0 items-center border-r-2 border-foreground p-1" />
      <p className="flex items-center px-4 py-3 text-base leading-snug">{signedOutText(reason)}</p>
    </div>
  );
}

import { EmbedFrame, embedMetadata } from "@/components/embed/EmbedFrame";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { keepWhole } from "@/components/ui/keep-whole";
import { RECEIPT_LAST_STATUS_SHOWN } from "@/lib/uscisSample";

/**
 * The embeddable USCIS receipt box. It asks nothing of us and keeps nothing: the answer opens on this site in a new
 * tab, so the number never reaches the frame's own address, an analytics event or the browser's storage.
 */
export const metadata = embedMetadata("uscis-receipt");

export default function UscisReceiptEmbed() {
  return (
    <EmbedFrame slug="uscis-receipt">
      <div data-embed="uscis-receipt" data-ph-no-capture className="ph-no-capture mx-auto w-full max-w-xl px-4">
        <UscisReceiptForm compact newTab />{" "}
        <p className="mt-4 text-base leading-relaxed text-soft">
          {keepWhole(
            RECEIPT_LAST_STATUS_SHOWN
              ? "The answer opens on PERM Tracker in a new tab: the last status our sample saw for the number, and the day we saw it."
              : "The answer opens on PERM Tracker in a new tab: what the receipt number encodes.",
          )}
        </p>
      </div>
    </EmbedFrame>
  );
}

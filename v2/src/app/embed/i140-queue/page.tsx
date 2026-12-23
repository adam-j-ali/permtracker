import { EmbedFrame, embedMetadata } from "@/components/embed/EmbedFrame";
import { I140Queue } from "@/components/uscis/I140Queue";

// The I-140 queue by category, framed (see EmbedFrame). It's a section of the I-140 form page since Dec 23 2026; the
// embed keeps its address, because sites already carry it, and renders only that section.
export const revalidate = 86400;

export const metadata = embedMetadata("i140-queue");

export default function Embed() {
  return (
    <EmbedFrame slug="i140-queue">
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6">
        <I140Queue />
      </div>
    </EmbedFrame>
  );
}

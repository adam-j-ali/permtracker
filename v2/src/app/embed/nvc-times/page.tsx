import { EmbedFrame, embedMetadata } from "@/components/embed/EmbedFrame";
import ToolPage from "@/app/(site)/(public)/nvc-processing-times/page";

// The board's own page, framed (see EmbedFrame). Same data window as the page.
export const revalidate = 86400;

export const metadata = embedMetadata("nvc-times");

export default function Embed() {
  return (
    <EmbedFrame slug="nvc-times">
      <ToolPage />
    </EmbedFrame>
  );
}

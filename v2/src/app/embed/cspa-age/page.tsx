import { EmbedFrame, embedMetadata } from "@/components/embed/EmbedFrame";
import ToolPage from "@/app/(site)/(public)/tools/cspa-age-calculator/page";

// The tool's own page, framed (see EmbedFrame). Same data window as the page.
export const revalidate = 86400;

export const metadata = embedMetadata("cspa-age");

export default function Embed() {
  return (
    <EmbedFrame slug="cspa-age">
      <ToolPage />
    </EmbedFrame>
  );
}

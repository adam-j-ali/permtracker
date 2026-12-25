import { EmbedFrame, embedMetadata } from "@/components/embed/EmbedFrame";
import ToolPage from "@/app/(site)/(public)/tools/n400-early-filing/page";

// The tool's own page, framed (see EmbedFrame). Same data window as the page.
export const dynamic = "force-static";

export const metadata = embedMetadata("n400-early-filing");

export default function Embed() {
  return (
    <EmbedFrame slug="n400-early-filing">
      <ToolPage />
    </EmbedFrame>
  );
}

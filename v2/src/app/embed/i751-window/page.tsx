import { EmbedFrame, embedMetadata } from "@/components/embed/EmbedFrame";
import ToolPage from "@/app/(site)/(public)/tools/i751-filing-window/page";

// The tool's own page, framed (see EmbedFrame). Same data window as the page.
export const dynamic = "force-static";

export const metadata = embedMetadata("i751-window");

export default function Embed() {
  return (
    <EmbedFrame slug="i751-window">
      <ToolPage />
    </EmbedFrame>
  );
}

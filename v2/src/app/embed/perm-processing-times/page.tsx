import { EmbedFrame, embedMetadata } from "@/components/embed/EmbedFrame";
import { WaitSection } from "@/components/board/perm/WaitSection";

// The PERM board's wait answer and its figures, framed (see EmbedFrame). The board renders the same section, and the
// embed renders only it, so a site pasting the box doesn't load the whole board. Same data window as the board.
export const revalidate = 3600;

export const metadata = embedMetadata("perm-processing-times");

export default function Embed() {
  return (
    <EmbedFrame slug="perm-processing-times">
      <WaitSection />
    </EmbedFrame>
  );
}

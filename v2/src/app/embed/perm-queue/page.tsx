import { EmbedFrame, embedMetadata } from "@/components/embed/EmbedFrame";
import { PermBoard } from "@/components/board/perm/PermBoard";

// The PERM board, framed (see EmbedFrame), without the decisions and filings sections: their lists read data routes
// behind the browser check, which a frame on another site can't pass. Same data window as the page.
export const revalidate = 3600;

export const metadata = embedMetadata("perm-queue");

export default function Embed() {
  return (
    <EmbedFrame slug="perm-queue">
      <PermBoard />
    </EmbedFrame>
  );
}

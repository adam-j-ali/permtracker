import type { PictureFont } from "@/lib/pictureFontMetrics";
import type { PictureLayout } from "@/lib/timelinePictureLayout";

/**
 * A timeline picture drawn as an SVG from its layout (src/lib/timelinePictureLayout.ts): the preview beside the
 * buttons that save it, and the example on the pages that link to the picture maker. The PNG a person saves is the
 * same layout drawn on a canvas (src/lib/timelinePictureCanvas.ts).
 *
 * The page's own faces draw the words (the layout measured the same faces), so the preview needs no extra download.
 * One image to a screen reader, named by `label`.
 */
const FONT: Record<PictureFont, { fontFamily: string; fontWeight: number }> = {
  heading: { fontFamily: "var(--font-heading), 'Space Grotesk', sans-serif", fontWeight: 700 },
  body: { fontFamily: "var(--font-body), Inter, sans-serif", fontWeight: 500 },
  bold: { fontFamily: "var(--font-body), Inter, sans-serif", fontWeight: 600 },
};

export function TimelinePictureSvg({ layout, label, className }: { layout: PictureLayout; label: string; className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${layout.width} ${layout.height}`}
      role="img"
      aria-label={label}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
    >
      {layout.ops.map((o, i) => {
        if (o.op === "rect") {
          return <rect key={i} x={o.x} y={o.y} width={o.w} height={o.h} fill={o.fill} stroke={o.stroke} strokeWidth={o.strokeWidth} />;
        }
        if (o.op === "circle") {
          return <circle key={i} cx={o.cx} cy={o.cy} r={o.r} fill={o.fill} stroke={o.stroke} strokeWidth={o.strokeWidth} />;
        }
        return (
          <text key={i} x={o.x} y={o.y} fill={o.fill} fontSize={o.size} textAnchor={o.align === "right" ? "end" : "start"} style={FONT[o.font]}>
            {`${o.text} `}
          </text>
        );
      })}
    </svg>
  );
}

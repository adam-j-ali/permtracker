import "./stop-art.css";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * A flat picture for each stop of a case, whole at 48 pixels: one object, an ink edge, two or three colours. `idle`
 * draws the same picture in grey, for a stop the case hasn't reached.
 */
export type StopArtName =
  | "received"
  | "biometrics"
  | "evidence"
  | "answered"
  | "transfer"
  | "interview"
  | "processing"
  | "decision"
  | "approved"
  | "denied"
  | "closed"
  | "made"
  | "mailed"
  | "delivered";

/** The colours, each a variable so a stop that's still ahead turns grey in one place. */
const C = {
  ink: "var(--art-ink)",
  line: "var(--art-line)",
  paper: "var(--art-paper)",
  blue: "var(--art-blue)",
  sky: "var(--art-sky)",
  lime: "var(--art-lime)",
  amber: "var(--art-amber)",
  sun: "var(--art-sun)",
  red: "var(--art-red)",
  stone: "var(--art-stone)",
  skin: "var(--art-skin)",
  skin2: "var(--art-skin2)",
} as const;

const Page = ({ children, lines = 3 }: { children?: ReactNode; lines?: number }) => (
  <>
    <path d="M17 9h28l13 13v49H17z" fill={C.paper} />
    <path d="M45 9v13h13z" fill={C.sky} />
    {Array.from({ length: lines }, (_, i) => (
      <path key={i} d={`M25 ${24 + i * 9}h${i === 0 ? 13 : 24}`} fill="none" />
    ))}
    {children}
  </>
);

const Seal = ({ fill, children }: { fill: string; children: ReactNode }) => (
  <>
    <circle cx="54" cy="57" r="15" fill={fill} />
    <g fill="none" strokeWidth="3.6">
      {children}
    </g>
  </>
);

const Folder = ({ children }: { children?: ReactNode }) => (
  <>
    <path d="M9 21h20l6 7h33v38H9z" fill={C.amber} />
    <path d="M20 14h36v34H20z" fill={C.paper} />
    <path d="M27 22h22M27 29h15" fill="none" />
    <path d="M9 36h59v30H9z" fill={C.sun} />
    {children}
  </>
);

const Card = () => (
  <>
    <path d="M8 19h64v43H8z" fill={C.paper} />
    <path d="M8 19h64v10H8z" fill={C.lime} />
    <path d="M15 36h18v19H15z" fill={C.sky} />
    <circle cx="24" cy="43" r="4.2" fill={C.skin} />
    <path d="M17 55c0-9 14-9 14 0z" fill={C.blue} />
    <path d="M40 38h24M40 46h24M40 54h14" fill="none" />
  </>
);

const PICTURES: Record<StopArtName, ReactNode> = {
  received: (
    <>
      <path d="M10 35 40 12l30 23z" fill={C.blue} />
      <path d="M19 19h42v34H19z" fill={C.paper} />
      <path d="M27 27h16M27 35h26" fill="none" />
      <path d="M10 35l30 20 30-20v33H10z" fill={C.sky} />
      <path d="M10 68l22-18M70 68 48 50" fill="none" />
    </>
  ),
  biometrics: (
    <>
      <path d="M13 8h54v64H13z" fill={C.sky} />
      <path d="M20 15h40v50H20z" fill={C.paper} />
      <g fill="none" strokeWidth="2.8">
        <path d="M26 45v-5a14 14 0 0 1 28 0v7" />
        <path d="M31 53V40a9 9 0 0 1 18 0v14" />
        <path d="M36 57V40a4 4 0 0 1 8 0v18" />
      </g>
      <path d="M20 47h40" fill="none" stroke={C.lime} strokeWidth="4" />
    </>
  ),
  evidence: (
    <Folder>
      <Seal fill={C.red}>
        <path d="M54 49v9M54 64.4v.2" />
      </Seal>
    </Folder>
  ),
  answered: (
    <Folder>
      <Seal fill={C.lime}>
        <path d="M54 65V50M47.500 56l6.500-6.500L60.500 56" />
      </Seal>
    </Folder>
  ),
  transfer: (
    <>
      <path d="M7 34h22v36H7z" fill={C.stone} />
      <path d="M51 22h22v48H51z" fill={C.blue} />
      <path d="M13 42h10M13 50h10M57 31h10M57 39h10M57 47h10" fill="none" />
      <path d="M22 14h20V8l12 9-12 9v-6H22z" fill={C.lime} />
      <path d="M4 70h72" fill="none" stroke={C.line} />
    </>
  ),
  interview: (
    <>
      <path d="M31 7h26v15H46l-6 6v-6h-9z" fill={C.lime} />
      <path d="M9 58V48a11 11 0 0 1 22 0v10z" fill={C.blue} />
      <path d="M49 58V48a11 11 0 0 1 22 0v10z" fill={C.sun} />
      <circle cx="20" cy="29" r="7.500" fill={C.skin} />
      <circle cx="60" cy="33" r="7.500" fill={C.skin2} />
      <path d="M6 54h68v8H6z" fill={C.amber} />
      <path d="M14 62v10M66 62v10" fill="none" stroke={C.line} strokeWidth="4" />
    </>
  ),
  processing: (
    <Page>
      <path d="m57 62 11 11" fill="none" stroke={C.line} strokeWidth="6" />
      <circle cx="49" cy="53" r="13" fill={C.sky} />
      <path d="M42 53h14M42 47.500h10M42 58.500h9" fill="none" strokeWidth="2" />
    </Page>
  ),
  decision: (
    <Page>
      <Seal fill={C.sun}>
        <path d="M49 53.500a5 5 0 1 1 7 4.400c-1.600.8-2 1.700-2 3M54 65.400v.2" strokeWidth="3" />
      </Seal>
    </Page>
  ),
  approved: (
    <Page>
      <Seal fill={C.lime}>
        <path d="m47 57.500 5 5 9.500-10.500" />
      </Seal>
    </Page>
  ),
  denied: (
    <Page>
      <Seal fill={C.red}>
        <path d="m49 52 10 10M59 52 49 62" />
      </Seal>
    </Page>
  ),
  closed: (
    <Folder>
      <Seal fill={C.stone}>
        <path d="M47 57h14" />
      </Seal>
    </Folder>
  ),
  made: <Card />,
  mailed: (
    <>
      <path d="M5 21h41v37H5z" fill={C.paper} />
      <path d="M46 32h15l13 14v12H46z" fill={C.blue} />
      <path d="M52 38h7l7 8H52z" fill={C.paper} />
      <path d="M14 30h23v16H14z" fill={C.lime} />
      <path d="m14 30 11.500 9L37 30" fill="none" />
      <circle cx="20" cy="60" r="7.500" fill={C.stone} />
      <circle cx="59" cy="60" r="7.500" fill={C.stone} />
    </>
  ),
  delivered: (
    <>
      <path d="M35 53h10v21H35z" fill={C.stone} />
      <path d="M24 21h32a15 15 0 0 1 15 15v18H24z" fill={C.blue} />
      <path d="M9 54V36a15 15 0 0 1 30 0v18z" fill={C.sky} />
      <path d="M14 38h30v14H14z" fill={C.paper} />
      <path d="M14 38h30v5H14z" fill={C.lime} />
      <path d="M57 37V11h12v9H57" fill={C.red} />
    </>
  ),
};

export function StopArt({ name, idle = false, className }: { name: StopArtName; idle?: boolean; className?: string }) {
  return (
    <svg
      viewBox="0 0 80 80"
      aria-hidden="true"
      focusable="false"
      className={cn("stop-art", idle && "stop-art-idle", className)}
      stroke={C.ink}
      strokeWidth="2.400"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {PICTURES[name]}
    </svg>
  );
}

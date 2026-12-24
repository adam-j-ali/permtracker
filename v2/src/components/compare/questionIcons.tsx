import {
  BellRingingIcon,
  BrowserIcon,
  BuildingsIcon,
  CalendarCheckIcon,
  CalendarDotsIcon,
  ChatsIcon,
  CodeIcon,
  CurrencyDollarIcon,
  DatabaseIcon,
  DeviceMobileIcon,
  DownloadSimpleIcon,
  EnvelopeSimpleIcon,
  FileTextIcon,
  GavelIcon,
  GiftIcon,
  GlobeHemisphereWestIcon,
  HandshakeIcon,
  HourglassIcon,
  IdentificationCardIcon,
  MagnifyingGlassIcon,
  MegaphoneSimpleIcon,
  PlantIcon,
  StackIcon,
  TranslateIcon,
  UserMinusIcon,
  UsersThreeIcon,
  BriefcaseIcon,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";

import type { RowKey } from "@/lib/compare/trackers";
import { cn } from "@/lib/utils";

/** Each question's own picture, so a long comparison can be scanned by eye. */
const ICONS: Record<RowKey, Icon> = {
  lookup: MagnifyingGlassIcon,
  pending: HourglassIcon,
  source: DatabaseIcon,
  uscis: IdentificationCardIcon,
  blocks: StackIcon,
  accountCodes: CodeIcon,
  roads: UsersThreeIcon,
  nvc: GlobeHemisphereWestIcon,
  court: GavelIcon,
  wage: CurrencyDollarIcon,
  lca: BriefcaseIcon,
  seasonal: PlantIcon,
  alerts: EnvelopeSimpleIcon,
  push: BellRingingIcon,
  bulletinAlerts: CalendarCheckIcon,
  employers: BuildingsIcon,
  bulletin: CalendarDotsIcon,
  forms: FileTextIcon,
  community: ChatsIcon,
  attorney: BrowserIcon,
  firmLink: HandshakeIcon,
  app: DeviceMobileIcon,
  languages: TranslateIcon,
  noAccount: UserMinusIcon,
  free: GiftIcon,
  noAds: MegaphoneSimpleIcon,
  openData: DownloadSimpleIcon,
};

export function QuestionIcon({ row, className }: { row: RowKey; className?: string }) {
  const Glyph = ICONS[row];
  return (
    <span aria-hidden="true" className={cn("inline-flex size-9 shrink-0 items-center justify-center border-2 border-foreground bg-[#DDEBFF] dark:bg-[#1B2A40]", className)}>
      <Glyph weight="fill" className="size-5" />
    </span>
  );
}

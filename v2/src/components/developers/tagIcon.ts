import {
  BellRingingIcon,
  BooksIcon,
  BriefcaseIcon,
  BroadcastIcon,
  BuildingsIcon,
  CalendarCheckIcon,
  ClockCountdownIcon,
  DatabaseIcon,
  DownloadSimpleIcon,
  GavelIcon,
  GlobeHemisphereWestIcon,
  ListMagnifyingGlassIcon,
  MagnifyingGlassIcon,
  QueueIcon,
  UserCircleIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react/ssr";

/** An icon for each family of endpoints and tools, by its name; a new family gets the database. */
const TAG_ICONS: ReadonlyArray<[RegExp, typeof DatabaseIcon]> = [
  [/case/i, MagnifyingGlassIcon],
  [/queue/i, QueueIcon],
  [/tim/i, ClockCountdownIcon],
  [/estimat|predict/i, CalendarCheckIcon],
  [/employer|layoff|debar/i, BuildingsIcon],
  [/firm|attorney/i, UsersThreeIcon],
  [/wage|lca|job/i, BriefcaseIcon],
  [/consul|visa|bulletin/i, GlobeHemisphereWestIcon],
  [/court|immigration/i, GavelIcon],
  [/report|communit/i, BroadcastIcon],
  [/record|uscis/i, BooksIcon],
  [/lookup|search/i, ListMagnifyingGlassIcon],
  [/export/i, DownloadSimpleIcon],
  [/webhook|watch/i, BellRingingIcon],
  [/account/i, UserCircleIcon],
];

export const tagIcon = (name: string) => TAG_ICONS.find(([re]) => re.test(name))?.[1] ?? DatabaseIcon;

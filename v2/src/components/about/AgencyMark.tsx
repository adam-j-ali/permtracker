import { BankIcon, GavelIcon, MapPinIcon, ScalesIcon, ShieldIcon } from "@phosphor-icons/react/ssr";

import { SiteImage } from "@/components/ui/site-image";
import type { AgencyKey } from "@/lib/sourceAgencies";

/** The seals the site holds, each its agency's own full-colour file; a source without one takes a plain icon. */
const SEALS: Partial<Record<AgencyKey, string>> = {
  dol: "/agency/dol-seal.png",
  uscis: "/agency/dhs-seal.png",
  state: "/agency/dos-seal.png",
};

const ICONS: Partial<Record<AgencyKey, typeof BankIcon>> = {
  justice: GavelIcon,
  enforcement: ShieldIcon,
  courts: ScalesIcon,
  states: MapPinIcon,
};

/** A source's mark beside its name: decorative, since the name says who it is. */
export function AgencyMark({ agency }: { agency: AgencyKey }) {
  const seal = SEALS[agency];
  if (seal) return <SiteImage src={seal} alt="" width={40} height={40} className="size-10 shrink-0 object-contain" />;
  const Icon = ICONS[agency] ?? BankIcon;
  return (
    <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center border-2 border-border bg-card">
      <Icon className="size-6" />
    </span>
  );
}

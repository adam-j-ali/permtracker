import { MapPinIcon, PhoneIcon } from "@phosphor-icons/react/ssr";

import { courtPhone, directionsHref } from "@/lib/eoirCourts";
import { cn } from "@/lib/utils";

const ACTION = "link inline-flex min-h-11 items-center gap-1.5 font-semibold";

/**
 * A court's address, its phone and a way there, from EOIR's court list. Each part shows only where the list gives it,
 * and nothing at all when it gives neither.
 */
export function CourtContact({ address, phone, className }: { address: string | null | undefined; phone: string | null | undefined; className?: string }) {
  const call = courtPhone(phone);
  if (!address && !call) return null;
  return (
    <div className={cn("flex flex-wrap items-center gap-x-5", className)}>
      {address ? <p className="w-full">{address}</p> : null}{" "}
      {call ? (
        call.href ? (
          <a href={call.href} className={ACTION}>
            <PhoneIcon aria-hidden="true" weight="bold" className="size-4" /> Call {call.text}
          </a>
        ) : (
          <p className="min-h-11 content-center">{`Court phone: ${call.text}`}</p>
        )
      ) : null}{" "}
      {address ? (
        <a href={directionsHref(address)} className={ACTION} target="_blank" rel="noopener noreferrer">
          <MapPinIcon aria-hidden="true" weight="bold" className="size-4" /> Directions to the court
        </a>
      ) : null}
    </div>
  );
}

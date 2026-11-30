import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { cn } from "@/lib/utils";

/**
 * The /app page's picture: a phone's home screen with PERM Tracker on it, and the app open from there. The home
 * screen is drawn (plain tiles stand for the other apps; only our icon is the real file); the open app is a real
 * capture of the homepage at a phone's width, light and dark, swapped by the theme. Each phone scales as one piece
 * (a container), so the tiles keep their places at every width.
 */

/** The day the captures were taken, for the credit line. Retake them when the homepage changes. */
export const CAPTURED = "November 30, 2026";

const PHONE = "@container relative aspect-[390/844] w-full overflow-hidden border-[3px] border-[var(--object-border)]";

/** Where our icon sits among the 4 by 5 tiles. */
const OURS = 6;

export function HomeScreenPicture({ className }: { className?: string }) {
  return (
    <figure className={className}>
      <div className="mx-auto grid max-w-md grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-5">
        <div
          role="img"
          aria-label="A phone’s home screen with the PERM Tracker icon among the other apps. The icon is a green square with the letters PT."
          className={cn(PHONE, "bg-neutral-900")}
        >
          <div aria-hidden="true" className="grid grid-cols-4 gap-x-[9cqw] gap-y-[13cqw] px-[9cqw] pt-[20cqw]">
            {Array.from({ length: 20 }, (_, i) =>
              i === OURS ? (
                <div key={i} className="relative">
                  {/* eslint-disable-next-line @next/next/no-img-element -- the app's own icon file */}
                  <img
                    src="/icon-192.png"
                    alt=""
                    width={192}
                    height={192}
                    className="block aspect-square w-full outline outline-[1.2cqw] outline-offset-[1.2cqw] outline-primary"
                  />{" "}
                  <span className="absolute left-1/2 top-full mt-[3cqw] -translate-x-1/2 whitespace-nowrap text-sm font-semibold text-white">
                    PERM Tracker
                  </span>
                </div>
              ) : (
                <div key={i} className="aspect-square w-full bg-white/15" />
              ),
            )}
          </div>
        </div>{" "}
        <ArrowRightIcon weight="bold" aria-hidden="true" className="size-6 text-foreground sm:size-8" />{" "}
        <div className={cn(PHONE, "bg-background")}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a fixed capture, sized by its phone */}
          <img
            src="/images/app/home-phone-light.webp"
            alt="PERM Tracker opened from the home screen: the homepage fills the phone, with no address bar, showing the month DOL is deciding and the case lookup."
            width={780}
            height={1688}
            fetchPriority="high"
            className="block h-full w-full object-cover object-top dark:hidden"
          />{" "}
          {/* eslint-disable-next-line @next/next/no-img-element -- the same capture in the dark theme */}
          <img
            src="/images/app/home-phone-dark.webp"
            alt="PERM Tracker opened from the home screen: the homepage fills the phone, with no address bar, showing the month DOL is deciding and the case lookup."
            width={780}
            height={1688}
            loading="lazy"
            className="hidden h-full w-full object-cover object-top dark:block"
          />
        </div>
      </div>{" "}
      <figcaption className="mx-auto mt-4 max-w-md text-sm leading-relaxed text-muted-foreground">
        Opened from the home screen, it fills the screen, with no address bar. Our homepage, captured {CAPTURED}.
      </figcaption>
    </figure>
  );
}

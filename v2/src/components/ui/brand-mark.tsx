import { SiteImage } from "@/components/ui/site-image";

import { cn } from "@/lib/utils";

/**
 * A social network's own full-colour mark, used unchanged, only where its owner allows it. The image is decorative:
 * the button or link around it names the network for screen readers.
 *
 * Telegram (public/images/brands/telegram.svg, the Logo.svg in the zip on https://telegram.org/tour/screenshots, read
 * Dec 22, 2026): "Please feel free to use these Telegram logos for article illustrations, graphs, 'forward to
 * Telegram' buttons, etc. Just make sure people understand you're not representing Telegram officially."
 *
 * LinkedIn (public/images/brands/linkedin-in.png, LI-In-Bug.png in the [in] Logo zip on
 * https://brand.linkedin.com/downloads; rules at https://brand.linkedin.com/in-logo, read Dec 22, 2026): allowed as a
 * link to our own company page and in a row of social icons showing where we are. A "Share" button is only for API
 * developers with a client ID, so share buttons don't use it. Don't change its colour or shape.
 *
 * WhatsApp, Facebook and X have no file here: their brand pages refused the request, so those keep one-colour icons.
 */
const BRANDS = {
  telegram: { src: "/images/brands/telegram.svg", width: 1000, height: 1000 },
  linkedin: { src: "/images/brands/linkedin-in.png", width: 635, height: 540 },
} as const;

export type Brand = keyof typeof BRANDS;

export function BrandMark({ brand, className }: { brand: Brand; className?: string }) {
  const { src, width, height } = BRANDS[brand];
  return <SiteImage src={src} width={width} height={height} alt="" aria-hidden="true" unoptimized className={cn("size-4 shrink-0 object-contain", className)} />;
}

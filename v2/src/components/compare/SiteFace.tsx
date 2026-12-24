import { BoldPicture } from "@/components/ui/bold-picture";
import { SiteImage } from "@/components/ui/site-image";
import { cn } from "@/lib/utils";

/** The first screen of a site, filling the box it's given, or a drawn phone where a tracker has only a store page. Beside its name, so it carries no words of its own. */
export function SiteFace({ src, sizes, eager = false, className }: { src: string | null | undefined; sizes: string; eager?: boolean; className?: string }) {
  return src ? (
    <SiteImage src={src} width={960} height={540} alt="" sizes={sizes} loading={eager ? "eager" : "lazy"} className={cn("block h-full w-full bg-tint object-cover object-left-top", className)} />
  ) : (
    <BoldPicture name="phone" className={cn("flex h-full w-full items-center justify-center p-2 [&_img]:h-full [&_img]:max-h-32 [&_img]:w-auto [&_img]:max-w-full", className)} />
  );
}

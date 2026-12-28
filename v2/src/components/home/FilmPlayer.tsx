"use client";

import { useState } from "react";
import { SiteImage } from "@/components/ui/site-image";
import type { Film } from "@/lib/constants/films";

/** A phone held upright gets the film drawn upright: in a wide one its words are a few millimetres tall. */
const UPRIGHT_PHONE = "(max-width: 639px) and (orientation: portrait)";

/** The player takes the pressed button's place: the keyboard goes with it, and the taller upright film comes into view. */
function takeOver(player: HTMLVideoElement | null) {
  player?.focus({ preventScroll: true });
  player?.scrollIntoView?.({ block: "nearest" });
}

/**
 * The film's thumbnail as a play button; the browser's own player only once
 * pressed. The thumbnail carries the title and running time, and the native
 * control bar would sit over its bottom edge, so it stays hidden until the
 * film plays. Nothing of the film downloads before then.
 */
export function FilmPlayer({ film }: { film: Pick<Film, "src" | "phoneSrc" | "poster" | "title" | "duration"> }) {
  const [playing, setPlaying] = useState<"wide" | "upright" | null>(null);
  const { poster, title, duration } = film;
  const time = `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, "0")}`;

  if (playing) {
    const upright = playing === "upright";
    return (
      <video
        ref={takeOver}
        controls
        autoPlay
        playsInline
        poster={poster}
        width={upright ? 720 : 1280}
        height={upright ? 1280 : 720}
        className={upright ? "block aspect-[9/16] h-auto max-h-[85svh] w-full object-contain" : "block aspect-video h-auto w-full"}
        aria-label={title}
      >
        <source src={upright ? film.phoneSrc : film.src} type="video/mp4" />
      </video>
    );
  }

  // The play button is drawn into the thumbnail itself (bottom left, clear
  // of the picture), so the whole image is the button and nothing is laid
  // over it.
  return (
    <button
      type="button"
      onClick={() => setPlaying(window.matchMedia(UPRIGHT_PHONE).matches ? "upright" : "wide")}
      aria-label={`Play the film: ${title}, ${time}`}
      className="block w-full transition-[filter] duration-150 hover:brightness-[1.04] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-ring"
    >
      <SiteImage src={poster} alt="" width={1280} height={720} unoptimized loading="lazy" className="block aspect-video h-auto w-full" />
    </button>
  );
}

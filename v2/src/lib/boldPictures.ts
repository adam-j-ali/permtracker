/**
 * The site's small colour pictures. Written by scripts/bold-pictures/build.mjs, with the SVGs under public/images/bold/:
 * change the drawing there. `ground` is the tint the page puts behind a picture, light theme then dark.
 */
export const BOLD_PICTURES = {
  month: { width: 276, height: 200, src: "/images/bold/month.svg", ground: ["#FCEBCB", "#3A2E17"] },
  wait: { width: 276, height: 200, src: "/images/bold/wait.svg", ground: ["#FFF3CC", "#38321A"] },
  date: { width: 276, height: 200, src: "/images/bold/date.svg", ground: ["#DDEBFF", "#1B2A40"] },
  email: { width: 276, height: 200, src: "/images/bold/email.svg", ground: ["#D9E6FF", "#1A2744"] },
  employer: { width: 276, height: 200, src: "/images/bold/employer.svg", ground: ["#DDEBFF", "#1B2A40"] },
  after: { width: 276, height: 200, src: "/images/bold/after.svg", ground: ["#DDF2E8", "#17322A"] },
  compass: { width: 276, height: 200, src: "/images/bold/compass.svg", ground: ["#DDEBFF", "#1B2A40"] },
  stamp: { width: 276, height: 200, src: "/images/bold/stamp.svg", ground: ["#DDF2E8", "#17322A"] },
  queue: { width: 276, height: 200, src: "/images/bold/queue.svg", ground: ["#FFF3CC", "#38321A"] },
  coins: { width: 276, height: 200, src: "/images/bold/coins.svg", ground: ["#FCEBCB", "#3A2E17"] },
  card: { width: 276, height: 200, src: "/images/bold/card.svg", ground: ["#DDF2E8", "#17322A"] },
  crate: { width: 276, height: 200, src: "/images/bold/crate.svg", ground: ["#FFF3CC", "#38321A"] },
  bars: { width: 276, height: 200, src: "/images/bold/bars.svg", ground: ["#D9E6FF", "#1A2744"] },
  books: { width: 276, height: 200, src: "/images/bold/books.svg", ground: ["#DDEBFF", "#1B2A40"] },
  practice: { width: 276, height: 200, src: "/images/bold/practice.svg", ground: ["#FCEBCB", "#3A2E17"] },
  safe: { width: 276, height: 200, src: "/images/bold/safe.svg", ground: ["#D9E6FF", "#1A2744"] },
  folder: { width: 276, height: 200, src: "/images/bold/folder.svg", ground: ["#FCEBCB", "#3A2E17"] },
  find: { width: 276, height: 200, src: "/images/bold/find.svg", ground: ["#DDEBFF", "#1B2A40"] },
  bell: { width: 276, height: 200, src: "/images/bold/bell.svg", ground: ["#FFF3CC", "#38321A"] },
  signpost: { width: 276, height: 200, src: "/images/bold/signpost.svg", ground: ["#DDF2E8", "#17322A"] },
  family: { width: 276, height: 200, src: "/images/bold/family.svg", ground: ["#FFF3CC", "#38321A"] },
  passport: { width: 276, height: 200, src: "/images/bold/passport.svg", ground: ["#DDEBFF", "#1B2A40"] },
  certificate: { width: 276, height: 200, src: "/images/bold/certificate.svg", ground: ["#D9E6FF", "#1A2744"] },
  shield: { width: 276, height: 200, src: "/images/bold/shield.svg", ground: ["#DDF2E8", "#17322A"] },
  scales: { width: 276, height: 200, src: "/images/bold/scales.svg", ground: ["#FCEBCB", "#3A2E17"] },
  globe: { width: 276, height: 200, src: "/images/bold/globe.svg", ground: ["#DDEBFF", "#1B2A40"] },
  map: { width: 276, height: 200, src: "/images/bold/map.svg", ground: ["#D9E6FF", "#1A2744"] },
  calculator: { width: 276, height: 200, src: "/images/bold/calculator.svg", ground: ["#FFF3CC", "#38321A"] },
  podium: { width: 276, height: 200, src: "/images/bold/podium.svg", ground: ["#DDEBFF", "#1B2A40"] },
  news: { width: 276, height: 200, src: "/images/bold/news.svg", ground: ["#D9E6FF", "#1A2744"] },
  gavel: { width: 276, height: 200, src: "/images/bold/gavel.svg", ground: ["#DDEBFF", "#1B2A40"] },
  cap: { width: 276, height: 200, src: "/images/bold/cap.svg", ground: ["#FCEBCB", "#3A2E17"] },
  plane: { width: 276, height: 200, src: "/images/bold/plane.svg", ground: ["#DDEBFF", "#1B2A40"] },
  belongings: { width: 276, height: 200, src: "/images/bold/belongings.svg", ground: ["#FFF3CC", "#38321A"] },
  plug: { width: 276, height: 200, src: "/images/bold/plug.svg", ground: ["#D9E6FF", "#1A2744"] },
} as const satisfies Record<string, { width: number; height: number; src: string; ground: readonly [string, string] }>;

export type BoldPictureName = keyof typeof BOLD_PICTURES;

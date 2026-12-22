import type { MetadataRoute } from 'next'

/**
 * The installed app (the /app page says how to add it). Held to Chromium's install criteria and Chrome's richer
 * install window by src/app/__tests__/manifest-installable.test.ts.
 *
 * The service worker Serwist registers on every page (next.config.ts, src/app/sw.ts) has a real fetch handler, which
 * Chrome's own install prompt still looks for; documents, scripts and styles always come from the network, so an
 * installed copy is always the live site.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    // The identity a browser gave every install before this was written (the start_url): kept, so they stay one app.
    id: '/start',
    name: 'PERM Tracker',
    short_name: 'PERM Tracker',
    description: 'Track your green card from PERM to the card, with alerts when it moves. Free.',
    // Signed in to the dashboard, everyone else to the homepage (src/proxy.ts, /start).
    start_url: '/start',
    scope: '/',
    display: 'standalone',
    lang: 'en',
    dir: 'ltr',
    background_color: '#ffffff',
    theme_color: '#2ECC40', // the site's green, matching icon-192.png and the viewport theme
    categories: ['business', 'productivity', 'utilities'],
    icons: [
      // The rounded tile, for places that show the icon as it is.
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      // The same mark on a full square, for launchers that cut their own shape: the letters sit inside the
      // middle 80% every mask keeps.
      { src: '/icon-maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    // Captures of the live homepage (each figure on it carries its own date), retaken when the homepage changes.
    screenshots: [
      {
        src: '/images/app/home-phone-light.webp',
        sizes: '780x1688',
        type: 'image/webp',
        form_factor: 'narrow',
        label: 'The homepage on a phone: the month DOL is deciding, and the case lookup',
      },
      {
        src: '/images/app/screenshot-wide.webp',
        sizes: '2560x1600',
        type: 'image/webp',
        form_factor: 'wide',
        label: 'The homepage on a computer: the month DOL is deciding, the case lookup and the day’s figures',
      },
    ],
    // A long press on the icon: the header's top tasks, the questions asked most (src/lib/siteMap.ts names them).
    shortcuts: [
      { name: 'PERM case status', url: '/perm-case-status' },
      // The PERM board: where DOL is, today's decisions so far, every filing month and the processing times.
      { name: 'PERM backlog', url: '/perm-queue' },
      { name: 'Wage requests', url: '/pwd-cases' },
      { name: 'USCIS and visas', url: '/after-perm' },
    ],
  }
}

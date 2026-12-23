/**
 * GET /api/google/window: where a Google sign-in that ran in its own window ends (src/lib/auth/googleWindow.ts).
 *
 * It tells the sign-in page behind it how it ended, and closes once that page has heard. With nobody listening it stays
 * and says so. A page of its own with no app code, analytics or outside script: it's on screen for a moment, and nothing
 * but this site reads its address. The proxy has already traded the code and taken it out.
 */
import { asOutcome, GOOGLE_WINDOW_CHANNEL, LOCKED_PATH, type GoogleWindowOutcome } from "@/lib/auth/googleWindow";
import { GOOGLE_UNFINISHED_TEXT } from "@/lib/auth/googleAttempt";
import { ACCOUNT_LOCKED_TEXT } from "@convex/lib/suspension";

const WORDS: Record<GoogleWindowOutcome, { heading: string; text: string; href: string; link: string }> = {
  done: { heading: "You're signed in", text: "You can close this window.", href: "/dashboard", link: "Go to your dashboard" },
  locked: { heading: "Account locked", text: ACCOUNT_LOCKED_TEXT, href: LOCKED_PATH, link: "Go to the sign-in page" },
  unfinished: { heading: "Not signed in", text: GOOGLE_UNFINISHED_TEXT, href: "/login", link: "Go to the sign-in page" },
};

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** Every value in it is this file's own; the address only picks which. */
function page(outcome: GoogleWindowOutcome): string {
  const w = WORDS[outcome];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Google sign-in | PERM Tracker</title>
<style>
:root { color-scheme: light dark; }
body { margin: 0; padding: 2rem 1.5rem; font: 1rem/1.6 system-ui, sans-serif; color: CanvasText; background: Canvas; }
h1 { margin: 0 0 .5rem; font-size: 1.5rem; line-height: 1.25; }
p { margin: 0 0 .5rem; }
a { display: inline-block; padding: .625rem 0; color: LinkText; }
</style>
</head>
<body>
<main>
<h1>${escapeHtml(w.heading)}</h1>
<p>${escapeHtml(w.text)}</p>
<p><a href="${escapeHtml(w.href)}">${escapeHtml(w.link)}</a></p>
</main>
<script>
if ("BroadcastChannel" in window) {
  const channel = new BroadcastChannel("${GOOGLE_WINDOW_CHANNEL}");
  channel.onmessage = (event) => {
    if (event.origin === location.origin && event.data && event.data.kind === "heard") window.close();
  };
  channel.postMessage({ kind: "ended", outcome: "${outcome}" });
}
</script>
</body>
</html>`;
}

export function GET(request: Request): Response {
  const outcome = asOutcome(new URL(request.url).searchParams.get("ended")) ?? "unfinished";
  return new Response(page(outcome), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}

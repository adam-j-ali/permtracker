/** Longest the site's server is waited for. */
const WAIT_MS = 8_000;

/**
 * Asks the site's server whether this browser's session is over, by the library's own renewal: the server trades the
 * cookie's refresh token, and answers no tokens and clears the cookies only for a session that has truly ended. Null
 * when it couldn't say.
 */
export async function sessionIsOver(): Promise<boolean | null> {
  try {
    const answer = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The real refresh token is in a cookie no page can read; any value here means "renew".
      body: JSON.stringify({ action: "auth:signIn", args: { refreshToken: "dummy" } }),
      signal: AbortSignal.timeout(WAIT_MS),
    });
    if (!answer.ok) return null;
    const { tokens } = (await answer.json()) as { tokens?: unknown };
    return tokens === undefined ? null : tokens === null;
  } catch {
    return null;
  }
}

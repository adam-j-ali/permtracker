/**
 * Whether an account's address turned product updates off. Product updates live on Resend's contact list (Settings,
 * Notifications: convex/marketingEmail.ts), and the Privacy Policy files the day-7 note among them, so that note asks
 * here first. An address not on the list hasn't turned them off (accounts are added before each send). A failed read
 * counts as off: a note someone may have declined never goes on a guess.
 */
export async function productUpdatesOff(email: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const key = process.env.AUTH_RESEND_KEY;
  if (!key) return true;
  try {
    const res = await fetcher(`https://api.resend.com/contacts/${encodeURIComponent(email)}`, {
      headers: { Authorization: `Bearer ${key}` },
    });
    if (res.status === 404) return false;
    if (!res.ok) return true;
    const data = (await res.json()) as { unsubscribed?: boolean };
    return data.unsubscribed !== false;
  } catch {
    return true;
  }
}

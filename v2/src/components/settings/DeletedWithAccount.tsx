/**
 * What deleting an account removes and what stays, for both of its dialogs (scheduled and at once), so the two never
 * say different things. What goes is convex/lib/deletion.ts purgeAllUserData; what stays is the Privacy Policy's own
 * list ("What deleting an account doesn't remove").
 */
export function DeletedWithAccount() {
  return (
    <>
      <ul className="list-disc space-y-1 pl-5 text-left text-sm">
        <li>Your cases, with their dates, notes and documents</li>{" "}
        <li>Your alerts, reminders and notifications</li>{" "}
        <li>Your chats with the assistant</li>{" "}
        <li>What you saved from your USCIS account</li>{" "}
        <li>Your profile, settings, calendar links, API keys and linked Telegram or browser extension</li>
      </ul>{" "}
      <p>
        Reviews you wrote, messages you sent us and star ratings you tapped in an email stay.{" "}
        <a href="/privacy#data-retention-deletion" target="_blank" rel="noopener" className="link">
          What stays and why
        </a>
        .
      </p>
    </>
  );
}

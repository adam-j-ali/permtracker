/**
 * The one reminder to confirm, the day after a sign-up nobody confirmed (convex/confirmReminder.ts): each thing asked
 * for, with that kind's own button under it.
 */
import { EmailLayout, ItemList, MainButton, Para, Small } from "./components";

export interface ConfirmReminderProps {
  /** One entry a kind of alert: what was asked for, in words, and the link that confirms all of that kind. */
  items: readonly { what: readonly string[]; confirmUrl: string }[];
  /** Lists ticked with an alert, which its link confirms too: "the weekly digest". */
  also?: readonly string[];
}

export function ConfirmReminder({ items, also = [] }: ConfirmReminderProps) {
  const several = items.length > 1 || (items[0]?.what.length ?? 0) > 1;
  return (
    <EmailLayout
      previewText={several ? "They start once you confirm this address." : "It starts once you confirm this address."}
      hideSettingsLink
      footerText="This address was entered for an email alert on PERM Tracker. It isn’t confirmed yet."
      hero={{
        title: several ? "Your alerts aren’t on yet" : "Your alert isn’t on yet",
        line: "One tap turns on what you asked for yesterday.",
        tint: "blue",
        picture: "bell",
      }}
    >
      {items.map(({ what, confirmUrl }) => (
        <div key={confirmUrl}>
          <ItemList items={what.map((title) => ({ title }))} />
          <MainButton href={confirmUrl}>{what.length > 1 ? "Confirm these alerts" : "Confirm this alert"}</MainButton>
        </div>
      ))}
      {also.length > 0 ? <Para>{`You also asked for ${also.join(" and ")}. Confirming an alert above confirms that too.`}</Para> : null}
      <Small>
        If you didn’t ask for this, ignore it. This is the only reminder, and an address nobody confirms is deleted after 30
        days.
      </Small>
    </EmailLayout>
  );
}

ConfirmReminder.PreviewProps = {
  items: [{ what: ["Changes to case G-100-26070-123456"], confirmUrl: "https://permtracker.app/case-alert/confirm?token=preview" }],
  also: ["the weekly digest"],
} satisfies ConfirmReminderProps;

export default ConfirmReminder;

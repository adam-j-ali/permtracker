/**
 * The confirmation for USCIS receipt alerts. A typo watches someone else's case, so each number stands above the button
 * with the office its first letters name. No status is shown: a receipt isn't checked until it's confirmed.
 */
import { EXAMPLE_ONLINE_RECEIPT } from "../lib/uscis/exampleReceipts";
import { Section } from "react-email";

import { ConfirmEmail, Facts, Para } from "./components";
import { MONO_STACK, SANS_STACK } from "./components/fonts";

export interface UscisConfirmReceipt {
  receipt: string;
  /** The office the receipt's three letters name, from USCIS's glossary, or null. */
  office: string | null;
  /** The DOL case number given with it, or null. */
  dolCaseNumber: string | null;
}

export interface UscisAlertConfirmProps {
  receipts: readonly UscisConfirmReceipt[];
  /** Absolute, purpose-scoped confirmation URL. */
  confirmUrl: string;
  /** The product-news box was ticked too: the same click confirms it, and the email has to say so. */
  includesNews?: boolean;
  includesNewsletter?: boolean;
}

export function UscisAlertConfirm({ receipts, confirmUrl, includesNews = false, includesNewsletter = false }: UscisAlertConfirmProps) {
  const several = receipts.length > 1;
  const first = receipts[0];
  return (
    <ConfirmEmail
      previewText={
        several
          ? `Confirm and we'll email you when USCIS changes the status of any of these ${receipts.length} receipts.`
          : "Confirm and we'll email you when USCIS changes the status of this receipt."
      }
      footerText={`This address was entered to be told when USCIS changes the status of ${several ? `${receipts.length} receipts` : "a receipt"}. It isn’t confirmed yet.`}
      title={several ? `Confirm alerts for ${receipts.length} receipts` : "Confirm your receipt alert"}
      line="An email each time USCIS changes the status."
      picture="bell"
      includesNews={includesNews}
      includesNewsletter={includesNewsletter}
      button="Confirm these alerts"
      confirmUrl={confirmUrl}
    >
      {several ? (
        <ReceiptList receipts={receipts} />
      ) : first ? (
        <Facts
          rows={[
            { label: "Your receipt number", value: first.receipt, mono: true },
            ...(first.office ? [{ label: "Office", value: first.office }] : []),
            ...(first.dolCaseNumber ? [{ label: "With DOL case", value: first.dolCaseNumber, mono: true }] : []),
          ]}
        />
      ) : null}
      <Para>
        {several
          ? "If these are your receipts, confirm below, and check each one against its I-797 notice first. A typo watches someone else’s case, or nothing."
          : "If that’s your receipt, confirm below, and check it against your I-797 notice first. A typo watches someone else’s case, or nothing."}
      </Para>
      <Para>We email a change usually within the hour, and every email says when we checked.</Para>
    </ConfirmEmail>
  );
}

function ReceiptList({ receipts }: { receipts: readonly UscisConfirmReceipt[] }) {
  return (
    <Section style={{ margin: "0 0 20px 0" }}>
      <table width="100%" cellPadding={0} cellSpacing={0} border={0} style={{ borderCollapse: "collapse" }}>
        <caption className="em-text-secondary" style={styles.caption}>
          The receipts this confirms
        </caption>
        <thead>
          <tr>
            <th scope="col" align="left" className="em-text-secondary" style={styles.head}>
              Receipt number
            </th>
            <th scope="col" align="left" className="em-text-secondary" style={styles.head}>
              Office
            </th>
          </tr>
        </thead>
        <tbody>
          {receipts.map((r) => (
            <tr key={r.receipt}>
              <td className="em-text em-divider" style={{ ...styles.cell, fontFamily: MONO_STACK, color: "#000001" }}>
                {r.receipt}
              </td>
              <td className="em-text-body em-divider" style={{ ...styles.cell, fontFamily: SANS_STACK, color: "#2A2A2A" }}>
                {r.office ?? "An office USCIS’s glossary doesn’t name"}
                {r.dolCaseNumber ? (
                  <>
                    {", with DOL case "}
                    <span style={{ whiteSpace: "nowrap" }}>{r.dolCaseNumber}</span>
                  </>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

const styles = {
  caption: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "20px", textAlign: "left" as const, paddingBottom: "6px" },
  head: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "20px", fontWeight: 600 as const, padding: "6px 6px 6px 0" },
  cell: { fontSize: "14px", lineHeight: "20px", padding: "8px 6px 8px 0", borderTop: "1px solid #D9D9D9" },
} as const;

UscisAlertConfirm.PreviewProps = {
  receipts: [{ receipt: EXAMPLE_ONLINE_RECEIPT, office: "USCIS online filing (ELIS)", dolCaseNumber: "G-100-26070-123456" }],
  confirmUrl: "https://permtracker.app/uscis-alert/confirm?token=preview",
} satisfies UscisAlertConfirmProps;

export default UscisAlertConfirm;

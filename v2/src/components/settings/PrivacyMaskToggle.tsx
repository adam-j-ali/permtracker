"use client";

/**
 * PrivacyMaskToggle
 *
 * Settings' switch for the privacy mask (src/lib/privacyMask.ts): client details blurred across the app for screen
 * sharing. It turns the mask through the same hook as the shortcut and the note's Turn off, so all three agree, and
 * the account keeps the choice for every browser it signs in on.
 */

import { Switch } from "@/components/ui/switch";
import { SwitchNote, switchLabelId, switchNaming } from "@/components/ui/switch-note";
import { Label } from "@/components/ui/label";
import { usePrivacyMask } from "@/components/security/PrivacyMask";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { PRIVACY_MASK_SHORTCUT, PRIVACY_MASK_SHORTCUT_MAC, privacyMaskLabel } from "@/lib/privacyMask";
import { SettingsCard } from "./SettingsCard";

export default function PrivacyMaskToggle() {
  const { on, turn } = usePrivacyMask();
  const side = useOnboardingOptional()?.side ?? null;

  return (
    <SettingsCard title="Screen sharing">
      <div className="flex items-center justify-between gap-4">
        <div className="flex-1">
          <Label id={switchLabelId("privacy-mask-toggle")} htmlFor="privacy-mask-toggle" className="text-sm font-medium text-foreground">
            {privacyMaskLabel(side)}
          </Label>
          <SwitchNote id="privacy-mask-toggle" className="mt-1">
            {side === "waiting"
              ? "Your name, employer, case and receipt numbers, email address, notes and documents are blurred on every page. "
              : "Names, employers, case and receipt numbers, email addresses, notes and documents are blurred on every page. "}
            The tab&apos;s title shows only PERM Tracker, and printing leaves them out. A field you&apos;re typing in
            stays readable.
          </SwitchNote>{" "}
          <p className="mt-2 text-sm text-muted-foreground">
            <kbd className="font-mono">{PRIVACY_MASK_SHORTCUT}</kbd>{" "}
            <span>(</span>
            <kbd className="font-mono">{PRIVACY_MASK_SHORTCUT_MAC}</kbd>{" "}
            <span>on a Mac) turns the blur on or off from any page.</span>
          </p>
        </div>
        <Switch
          id="privacy-mask-toggle"
          checked={on}
          onCheckedChange={(checked) => void turn(checked)}
          {...switchNaming("privacy-mask-toggle")}
          aria-keyshortcuts={PRIVACY_MASK_SHORTCUT}
          // The track is 24px tall; its pressable area reaches 44px.
          className="relative after:absolute after:-inset-2.5"
        />
      </div>
    </SettingsCard>
  );
}

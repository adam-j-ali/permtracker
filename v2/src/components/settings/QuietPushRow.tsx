"use client";

import { useEffect, useState } from "react";

import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SwitchNote, switchLabelId, switchNaming } from "@/components/ui/switch-note";
import { chooseQuietPush, quietPushChosen } from "@/lib/quietPush";
import { captureError } from "@/lib/sentry";
import { toast } from "@/lib/toast";

/**
 * The switch that keeps case details off a locked screen (src/lib/quietPush.ts). It belongs to this device, so it's
 * read from the browser and works with the account's own push off: notifications turned on from a page follow it too.
 */
export function QuietPushRow() {
  /** Null until the browser answers: the switch waits rather than showing a choice it hasn't read. */
  const [quiet, setQuiet] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let here = true;
    quietPushChosen()
      .then((v) => here && setQuiet(v))
      .catch((error: unknown) => captureError(error, { operation: "readQuietPush" }));
    return () => {
      here = false;
    };
  }, []);

  async function change(next: boolean) {
    setSaving(true);
    try {
      await chooseQuietPush(next);
      setQuiet(next);
      toast.success(next ? "Notifications here won't show case details" : "Notifications here show the details again");
    } catch (error) {
      captureError(error, { operation: "saveQuietPush" });
      toast.error("That didn't save. Try again in a moment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0 flex-1 space-y-0.5">
        <Label id={switchLabelId("quiet-push")} htmlFor="quiet-push" className="text-sm font-medium">
          Keep case details off the lock screen
        </Label>{" "}
        <SwitchNote id="quiet-push">
          Notifications on this device say only that there&apos;s an update or a deadline reminder. Case numbers, names
          and statuses stay out until you open one.
        </SwitchNote>
      </div>{" "}
      <Switch
        id="quiet-push"
        {...switchNaming("quiet-push")}
        checked={quiet === true}
        disabled={quiet === null || saving}
        onCheckedChange={change}
      />
    </div>
  );
}

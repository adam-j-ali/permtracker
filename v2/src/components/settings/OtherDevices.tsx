"use client";

import { useMutation, useQuery_experimental as useQueryState } from "convex/react";
import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { plainError } from "@/lib/caseWriteErrors";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { handleOperationError } from "@/lib/errors";
import { pushAddressHere } from "@/lib/pushSubscription";
import { api } from "@convex/_generated/api";
import { SettingsCard } from "./SettingsCard";

/**
 * "Sign out my other devices", for someone who left the account open somewhere (convex/accountLock.ts). This one stays
 * signed in. Nothing is drawn until the server says where else the account is open.
 */
export default function OtherDevices() {
  const { isSigningOut } = useAuthContext();
  const read = useQueryState({ query: api.accountLock.elsewhere, args: isSigningOut ? "skip" : {} });
  const signOut = useMutation(api.accountLock.signOutElsewhere);
  const result = useRef<HTMLParagraphElement>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<"signedOut" | "quietToo" | null>(null);
  const open = read.status === "success" ? read.data : null;
  if (!open) return null;

  const press = async () => {
    setBusy(true);
    try {
      setDone((await signOut({ here: await pushAddressHere() })) ? "quietToo" : "signedOut");
      // The button goes once there's nothing left to sign out.
      result.current?.focus();
    } catch (error) {
      handleOperationError(error, { userMessage: plainError(error, "Couldn’t sign them out. Try again.") });
    } finally {
      setBusy(false);
    }
  };
  const any = open.devices || open.extension;
  return (
    <SettingsCard title="Signed-in devices">
      <p ref={result} tabIndex={-1} role="status" className="text-base outline-none">
        {any && !done
          ? `This signs you out everywhere but here.${open.extension ? " You'll sign in to the Chrome extension again too, in every browser." : ""}`
          : done
            ? `Your other devices are signed out${done === "quietToo" ? ", and your account's notifications no longer go to them" : ""}. This one stays signed in.`
            : "This is the only device you're signed in on."}
      </p>{" "}
      {any && (
        <Button type="button" variant="outline" onClick={press} loading={busy} loadingText="Signing them out...">
          Sign out my other devices
        </Button>
      )}
    </SettingsCard>
  );
}

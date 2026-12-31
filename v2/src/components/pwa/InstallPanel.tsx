"use client";

import { useState } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { CheckCircleIcon, DesktopIcon, DeviceMobileIcon, InfoIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { useInstallPrompt } from "@/components/pwa/InstallPrompt";
import { deviceOf, GUIDES, IN_APP_WORDS, NO_INSTALL_WORDS, DEVICES } from "@/lib/pwa/installSteps";
import type { InstallView } from "@/lib/pwa/installGuide";
import { cn } from "@/lib/utils";

/**
 * This browser's way to add PERM Tracker to its home screen: the browser's own prompt behind one button where it
 * offers one, its steps in a line where it doesn't, or a plain note that it's installed already. The same box on
 * the /app page and in Settings (`where`).
 *
 * Before the page has read the device (and with scripts off) it says what works everywhere and links each
 * device's steps, so nothing waits on a script.
 */

type Asked = "idle" | "working" | "dismissed";

export function InstallPanel({ where, className }: { where: "page" | "settings"; className?: string }) {
  const { view, promptInstall } = useInstallPrompt(where);
  const [asked, setAsked] = useState<Asked>("idle");
  // The prompt is used up the moment it opens, so the view moves on; the button stays, working, until it answers.
  const [pressed, setPressed] = useState<InstallView | null>(null);
  const stepsHref = (id: string) => (where === "page" ? `#${id}` : `/app#${id}`);

  async function ask() {
    if (asked === "working") return;
    setAsked("working");
    setPressed(view);
    const outcome = await promptInstall();
    // An accepted prompt is followed by the browser's own "installed" event, which the view reads.
    setAsked(outcome === "dismissed" ? "dismissed" : "idle");
    setPressed(null);
  }

  const shown = asked === "working" && pressed ? pressed : view;
  return (
    <div className={cn("min-h-28", className)}>
      {asked === "dismissed" && shown?.kind !== "installed" ? (
        <p role="status" className="mb-3 text-base leading-relaxed text-soft">
          Not added. You can still add it from the browser&rsquo;s menu.
        </p>
      ) : null}
      <Body view={shown} asked={asked} onAsk={ask} stepsHref={stepsHref} />
    </div>
  );
}

function Body({
  view,
  asked,
  onAsk,
  stepsHref,
}: {
  view: InstallView | null;
  asked: Asked;
  onAsk: () => void;
  stepsHref: (id: string) => string;
}) {
  if (view === null) {
    return (
      <>
        <p className="text-base leading-relaxed">
          On an iPhone, tap Share, then Add to Home Screen. Android phones and computers add it from the browser&rsquo;s
          menu.
        </p>{" "}
        <ul className="mt-3 flex flex-wrap gap-x-6">
          {DEVICES.map((d) => (
            <li key={d.id}>
              <IntentLink href={stepsHref(d.id)} className="link inline-flex min-h-11 items-center font-bold">
                {d.name}
              </IntentLink>{" "}
            </li>
          ))}
        </ul>
      </>
    );
  }

  if (view.kind === "installed") {
    return (
      <p role="status" className="flex items-start gap-3 text-base leading-relaxed">
        <CheckCircleIcon weight="bold" aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-primary-text" />{" "}
        <span>
          {view.just
            ? "Added. Open PERM Tracker from your home screen or your apps."
            : "PERM Tracker is on this device, and you’re using it now."}
        </span>
      </p>
    );
  }

  if (view.kind === "button") {
    const Icon = view.device === "android" ? DeviceMobileIcon : DesktopIcon;
    return (
      <>
        <Button type="button" size="lg" onClick={onAsk} loading={asked === "working"}>
          <Icon weight="bold" aria-hidden="true" className="size-5" />{" "}
          {view.device === "android" ? "Add to home screen" : "Install on this computer"}
        </Button>{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">Your browser asks you to confirm.</p>
      </>
    );
  }

  if (view.kind === "in-app" || view.kind === "no-install") {
    return (
      <p className="flex items-start gap-3 text-base leading-relaxed">
        <InfoIcon weight="bold" aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-muted-foreground" />{" "}
        <span>{view.kind === "in-app" ? IN_APP_WORDS[view.device] : NO_INSTALL_WORDS}</span>
      </p>
    );
  }

  const guide = GUIDES[view.guide];
  return (
    <>
      <p className="text-base leading-relaxed">
        <span className="font-bold">In {guide.browser}:</span> {guide.short}
      </p>{" "}
      <Link href={stepsHref(deviceOf(view.guide))} className="link mt-2 inline-flex min-h-11 items-center font-bold">
        Each step, with pictures
      </Link>
    </>
  );
}

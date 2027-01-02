"use client";

import { useEffect, useRef, useState } from "react";

import type { Side } from "@/lib/audience";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const SAYS: Record<Side, { title: string; body: string }> = {
  waiting: {
    title: "You're now on the waiting side",
    body: "Your home page follows your own green card: where the case stands and what's next. Nothing you added was removed.",
  },
  managing: {
    title: "You're now on the case manager side",
    body: "Your home page is the dashboard of the cases you manage, with their deadlines. Nothing you added was removed.",
  },
};

/**
 * One short screen after an account changes sides, offering that side's tour. It shows when the saved role moves the
 * account across while the app is open, so once per switch; a first load, another account and setup itself show nothing.
 */
export function SideSwitched({ account, side, onTour }: { account: string | null; side: Side | null; onTour: () => void }) {
  const before = useRef<{ account: string; side: Side } | null>(null);
  const [switched, setSwitched] = useState<Side | null>(null);

  useEffect(() => {
    if (!account || !side) return;
    const last = before.current;
    before.current = { account, side };
    if (last && last.account === account && last.side !== side) setSwitched(side);
  }, [account, side]);

  if (!switched) return null;
  const { title, body } = SAYS[switched];

  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : setSwitched(null))}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>{" "}
          <DialogDescription className="text-base">{body}</DialogDescription>
        </DialogHeader>{" "}
        <DialogFooter>
          <Button variant="outline" className="min-h-11" onClick={() => setSwitched(null)}>
            Skip
          </Button>{" "}
          <Button
            className="min-h-11"
            onClick={() => {
              setSwitched(null);
              onTour();
            }}
          >
            Show me around
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

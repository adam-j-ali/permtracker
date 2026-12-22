"use client";

import type { ReactNode } from "react";
import { fmtISODate, fmtISOShort, type WindowStatus } from "./case-detail-utils";
import { keepWhole } from "@/components/ui/keep-whole";

interface WindowCardProps {
  ws: WindowStatus;
  title: string;
  stageColor: string;
  startDate?: string | null;
  endDate?: string | null;
  /** The rule that set the window, behind an (i) beside the title. */
  hint?: ReactNode;
}

/**
 * Shared window status card used by RecruitmentTab, ETA9089Tab, and I140Tab.
 * Displays a progress bar showing how far through a date window we are.
 */
export function WindowCard({ ws, title, stageColor, startDate, endDate, hint }: WindowCardProps) {
  // A window that crosses into another year names both years: "Jun 10" to "Jun 30" read as twenty days beside a
  // count of 198.
  const day = startDate && endDate && startDate.slice(0, 4) !== endDate.slice(0, 4) ? fmtISODate : fmtISOShort;
  return (
    <div>
      <div className="win-card">
        <div className="win-accent" style={{ background: stageColor }} />
        <div className="win-inner">
          <div className="win-header">
            <span className="win-title">
              {title}
              {hint}
            </span>{" "}
            <span className="win-chip" style={ws.chipStyle}>{ws.chip}</span>
          </div>
          {ws.days === null ? (
            // Done with (filed, or recruitment begun in time): no count, just what happened.
            <div className="win-hero">
              <div className="font-heading text-lg font-bold">{keepWhole(ws.label)}</div>
            </div>
          ) : (
            <div className="win-hero">
              <div>
                <span className="win-hero-num" style={{ color: stageColor }}>{ws.days}</span>{" "}
                <span className="win-hero-unit">{ws.days === 1 ? "day" : "days"}</span>
              </div>
              <div className="win-hero-label">{keepWhole(ws.label)}</div>
            </div>
          )}
          <div className="win-progress">
            <span className="win-date">{day(startDate)}</span>
            <div className="win-bar">
              <div
                className="win-bar-fill"
                // scaleX, not width. See .win-bar-fill in globals.css.
                style={{
                  transform: `scaleX(${ws.pct / 100})`,
                  background: stageColor,
                }}
              />
            </div>
            <span className="win-date">{day(endDate)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

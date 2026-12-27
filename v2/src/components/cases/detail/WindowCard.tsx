"use client";

import type { ReactNode } from "react";
import { fmtISODate, fmtISOShort, type WindowStatus } from "./case-detail-utils";
import { WindowGauge } from "./WindowGauge";
import { keepWhole } from "@/components/ui/keep-whole";

interface WindowCardProps {
  ws: WindowStatus;
  title: string;
  /** What the window's days are for: "to file the I-140". */
  to: string;
  stageColor: string;
  startDate?: string | null;
  endDate?: string | null;
  /** The rule that set the window, behind an (i) beside the title. */
  hint?: ReactNode;
}

/**
 * Shared window status card used by RecruitmentTab, ETA9089Tab, and I140Tab.
 * An open window draws how much of it is used; one ahead, done with or closed says so in words.
 */
export function WindowCard({ ws, title, to, stageColor, startDate, endDate, hint }: WindowCardProps) {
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
          {"use" in ws ? (
            <WindowGauge use={ws.use} to={to} />
          ) : (
            <div>
              {"days" in ws ? (
                <>
                  <div>
                    <span className="win-hero-num" style={{ color: stageColor }}>{ws.days}</span>{" "}
                    <span className="win-hero-unit">{ws.days === 1 ? "day" : "days"}</span>
                  </div>{" "}
                  <div className="win-hero-label">{keepWhole(ws.label)}</div>
                </>
              ) : (
                <div className="font-heading text-lg font-bold">{keepWhole(ws.label)}</div>
              )}
            </div>
          )}{" "}
          {/* A window whose quiet period outlasts it never opens, so it has no first day to say. */}
          {startDate && endDate && startDate <= endDate ? <p className="win-dates">{`${day(startDate)} to ${day(endDate)}`}</p> : null}
        </div>
      </div>
    </div>
  );
}

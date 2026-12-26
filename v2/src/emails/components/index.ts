/**
 * Email Components Barrel Export
 * Shared components for PERM Tracker email templates.
 */

export { EmailLayout } from "./EmailLayout";
export type { EmailLayoutProps } from "./EmailLayout";

export { EmailHero } from "./EmailHero";
export type { EmailHeroProps, EmailPicture, HeroTint } from "./EmailHero";

export { Facts, ItemList, LineLink, MainButton, NextStep, Para, PartTitle, SignOff, Small, WhichCase } from "./EmailParts";

export { BAR_FILL, BarList } from "./BarList";
export { BigDate, DeadlineList, DeadlineRows, distance, URGENCY_TINT } from "./DeadlineList";
export type { DeadlineListItem } from "./DeadlineList";

export { FigureTiles } from "./FigureTiles";
export { RoadBar } from "./RoadBar";
export type { BarRow } from "./BarList";

export { ConfirmEmail } from "./ConfirmEmail";

export { CodeBox } from "./CodeBox";

export { StepStrip } from "./StepStrip";
export type { StripStep } from "./StepStrip";

export { EmailButton } from "./EmailButton";
export type { EmailButtonProps } from "./EmailButton";

export { EmailHeader } from "./EmailHeader";
export type { EmailHeaderProps } from "./EmailHeader";

export { QueueStamp, MONO_STACK, SANS_STACK } from "./QueueStamp";
export type { QueueStampProps } from "./QueueStamp";

export { STATUS_BLOCK, StatusRail } from "./StatusRail";
export type { StatusRailProps } from "./StatusRail";

export { FigureTable } from "./FigureTable";
export type { FigureRow, FigureTableProps } from "./FigureTable";

export { EmailLinkList } from "./EmailLinkList";
export type { EmailLinkListItem } from "./EmailLinkList";

export { NextStepsBlock } from "./NextStepsBlock";
export type { NextStepsBlockProps } from "./NextStepsBlock";

export * from "./emailStyles";

'use client';

/**
 * ToolCallCard Component
 *
 * Displays tool invocations in chat. A finished step is one line (name and result) with its inputs folded under
 * it; a running step, or one waiting for an OK, shows the full card.
 *
 * Design: the site's calm look
 * - 2px black borders
 * - Hard shadows (2px 2px 0px)
 * - JetBrains Mono for technical text
 * - Motion animations (spring physics)
 *
 * States:
 * - pending: Shimmer effect + spinner
 * - success: Green accent + checkmark
 * - error: Red accent + X icon
 *
 * Permission Flow:
 * - If tool result contains `requiresPermission: true`, renders InChatConfirmationCard
 * - User can approve/deny; on approve, executes tool via /api/chat/execute-tool
 */

import { motion } from 'motion/react';
import { CheckCircleIcon, CircleNotchIcon, MagnifyingGlassIcon as Search, WarningIcon, XCircleIcon } from "@phosphor-icons/react";
import { cn } from '@/lib/utils';
import { springConfig } from '@/lib/motion';
import {
  getToolColor,
  getToolDisplayName,
  getToolLoadingMessage,
  TOOL_ICONS,
} from './tool-icons';
import {
  summarizeToolResult,
  summarizeToolArgs,
  isToolDenied,
  webResultLinks,
  type ToolCall,
} from './tool-result-summary';
import {
  extractPermissionRequest,
  changeLinesOf,
  parseToolResultString,
  getConfirmationError,
  type PermissionRequestResult,
  type ConfirmationStatus,
  type ToolConfirmationState,
} from '@/lib/ai/tool-confirmation-types';
import { downloadIn } from '@/lib/cases/exportLink';
import { InChatConfirmationCard } from './InChatConfirmationCard';
import { ResultDownload } from './ResultDownload';
import { ToolTrace } from './ToolTrace';
import { TOOL_ROW_WORDS } from '@/lib/ai/toolNames';
import { FoldCaret } from "@/components/data/Fold";

interface ToolCallCardProps {
  tool: string;
  arguments: string;
  result?: string;
  status: 'pending' | 'success' | 'error';
  executedAt?: number;
}

/**
 * Renders the appropriate icon for a tool
 * Declared outside component to avoid re-creation during render
 */
function ToolIcon({ tool, className }: { tool: string; className?: string }) {
  const IconComponent = TOOL_ICONS[tool] ?? Search;
  return <IconComponent className={className} />;
}

export function ToolCallCard({
  tool,
  arguments: args,
  result,
  status,
  executedAt,
}: ToolCallCardProps) {
  const toolColor = getToolColor(tool);
  const displayName = getToolDisplayName(tool);
  const loadingMessage = getToolLoadingMessage(tool);

  // Get summarized data
  const argSummary = summarizeToolArgs(tool, args);
  const resultSummary = status === 'success' ? summarizeToolResult(tool, result) : '';
  // What a web search found, as links under its fold.
  const webLinks = status === 'success' && tool === 'searchWeb' ? webResultLinks(result) : [];

  // The file an export made.
  const download = status === 'success' ? downloadIn(parseToolResultString(result)) : null;

  // Check if this is a permission request (returns true even when status is 'pending')
  const permissionRequest = result ? extractPermissionRequest(result) : null;
  const isAwaitingConfirmation = permissionRequest !== null;

  // Check if this tool was denied by the user (persisted as 'error' status with denied marker)
  const wasDenied = status === 'error' && isToolDenied(result);
  // Some of a change saved: amber, as on its card, never the red of nothing saved.
  const partly = status === 'error' && summarizeToolResult(tool, result) === 'Partly saved';
  const failed = status === 'error' && !wasDenied && !partly;

  // A finished step is one line, what it did and what it found, with its inputs folded under it (the owner's call, Oct 31
  // 2026: a finished step's card was too small and cramped to read). A running step or one waiting for an OK keeps the full card.
  if (status !== 'pending') {
    const outcome = wasDenied
      ? 'Cancelled, nothing changed'
      : status === 'error'
        ? (result ? summarizeToolResult(tool, result) : '') || 'Error occurred'
        : resultSummary;
    return (
      <>
      <details
        className={cn(
          'group group/fold border-l-4 bg-card',
          status === 'success' && 'border-l-primary',
          failed && 'border-l-destructive',
          partly && 'border-l-data-warn',
          wasDenied && 'border-l-muted-foreground opacity-60',
        )}
      >
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-2 text-sm md:pointer-fine:min-h-9 [&::-webkit-details-marker]:hidden">
          <span className={cn('flex-shrink-0', toolColor)}>
            <ToolIcon tool={tool} className="h-4 w-4" />
          </span>{" "}
          <span className="min-w-0 flex-1 py-1.5 [overflow-wrap:anywhere]">
            <span className="font-medium">{(!wasDenied && TOOL_ROW_WORDS[tool]) || displayName}</span>
            {outcome ? (
              <span className={cn(failed ? 'text-destructive' : partly ? 'text-data-warn-ink' : 'text-muted-foreground')} data-private>
                {`: ${outcome}`}
              </span>
            ) : null}
          </span>{" "}
          <span className="flex size-4 flex-shrink-0 items-center justify-center">
            {partly ? <WarningIcon aria-hidden="true" className="h-3.5 w-3.5 text-data-warn-ink" /> : <StatusIcon status={status} isDenied={wasDenied} />}
          </span>{" "}
          <FoldCaret className='size-4' />
        </summary>
        {argSummary.length > 0 ? (
          <div className="flex flex-wrap gap-x-3 gap-y-1 px-2 pb-2 pl-8">
            {argSummary.map(({ key, value }) => (
              <span key={key} className="font-mono text-sm min-w-0 [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">{key}:</span> <span className="text-foreground" data-private>{value}</span>
              </span>
            ))}
          </div>
        ) : null}
        {webLinks.length > 0 ? (
          <ul className="px-2 pb-2 pl-8">
            {webLinks.map((r) => (
              <li key={r.url}>
                <a href={r.url} target="_blank" rel="noopener noreferrer" className="block min-h-11 py-1.5 text-sm [overflow-wrap:anywhere]">
                  <span className="link">{r.title}</span>{" "}
                  <span className="block text-muted-foreground">{r.host}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        <ToolTrace tool={tool} args={args} result={result} executedAt={executedAt} />
      </details>
      {download ? <ResultDownload link={download} /> : null}
      </>
    );
  }

  // Running, or waiting for an OK: the full card.
  return (
    <motion.div
      initial={false}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={springConfig}
      className={cn(
        'relative overflow-hidden border-2 border-l-[6px] border-black bg-card shadow-hard-sm',
        // Amber while it waits for your OK, as on the permission card.
        isAwaitingConfirmation && 'border-l-data-warn',
      )}
    >
      <div className="p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className={cn('flex-shrink-0', toolColor)}>
              <ToolIcon tool={tool} className="h-4 w-4" />
            </div>
            <span className="font-mono text-sm font-medium truncate">{displayName}</span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            <StatusIcon status={status} isDenied={wasDenied} />
          </div>
        </div>

        {argSummary.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {argSummary.map(({ key, value }) => (
              // An ID or URL has no spaces to wrap at: let it break anywhere
              // rather than run under the card's overflow-hidden edge.
              <span key={key} className="font-mono text-sm min-w-0 [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">{key}:</span>{' '}
                <span className="text-foreground" data-private>{value}</span>
              </span>
            ))}
          </div>
        )}

        <div className="flex items-center gap-1.5">
          <span className={cn('text-sm italic', isAwaitingConfirmation ? 'text-data-warn-ink' : 'text-muted-foreground')}>
            {isAwaitingConfirmation ? 'Awaiting confirmation...' : loadingMessage}
          </span>
        </div>
      </div>
    </motion.div>
  );
}

/**
 * Status icon component with animations
 */
function StatusIcon({
  status,
  isDenied = false,
}: {
  status: 'pending' | 'success' | 'error';
  isDenied?: boolean;
}) {
  // Spinning loader for pending state
  if (status === 'pending') {
    return (
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
        className="text-primary"
      >
        <CircleNotchIcon className="h-3.5 w-3.5" />
      </motion.div>
    );
  }

  // Spring animation for result icons
  const springTransition = { type: 'spring' as const, stiffness: 500, damping: 25 };
  const Icon = status === 'success' ? CheckCircleIcon : XCircleIcon;
  const className = status === 'success'
    ? 'text-primary '
    : isDenied
      ? 'text-muted-foreground'
      : 'text-destructive ';

  return (
    <motion.div
      initial={false}
      animate={{ scale: 1 }}
      transition={springTransition}
      className={className}
    >
      <Icon className="h-3.5 w-3.5" />
    </motion.div>
  );
}

// ============================================================================
// Tool Call with Confirmation Support
// ============================================================================

interface ToolCallWithConfirmationProps {
  toolCall: ToolCall;
  permissionRequest: PermissionRequestResult | null;
  confirmationStatus: ConfirmationStatus | null;
  onApprove: () => void;
  onDeny: () => void;
  confirmationError?: string;
  confirmation?: ToolConfirmationState;
  busy?: boolean;
}

/**
 * Renders either InChatConfirmationCard (for permission requests) or ToolCallCard
 */
function ToolCallWithConfirmation({
  toolCall,
  permissionRequest,
  confirmationStatus,
  onApprove,
  onDeny,
  confirmationError,
  confirmation,
  busy,
}: ToolCallWithConfirmationProps) {
  // If this is a permission request, render the confirmation card
  if (permissionRequest && confirmationStatus) {
    return (
      <InChatConfirmationCard
        toolName={permissionRequest.toolName}
        toolCallId={permissionRequest.toolCallId}
        arguments={permissionRequest.arguments}
        description={permissionRequest.description}
        isDestructive={permissionRequest.permissionType === 'destructive'}
        status={confirmationStatus}
        onApprove={onApprove}
        onDeny={onDeny}
        error={confirmationError}
        partial={confirmation?.status === 'error' && confirmation.partial}
        changes={confirmation?.changes ?? changeLinesOf(permissionRequest.preview?.changes)}
        warning={confirmation?.warning ?? permissionRequest.warning}
        resultMessage={confirmation?.resultMessage}
        download={confirmation?.download}
        busy={busy}
      />
    );
  }

  // Otherwise, render the standard tool call card
  return (
    <ToolCallCard
      tool={toolCall.tool}
      arguments={toolCall.arguments}
      result={toolCall.result}
      status={toolCall.status}
      executedAt={toolCall.executedAt}
    />
  );
}

// ============================================================================
// Tool Call List (with confirmation system)
// ============================================================================

interface ToolCallListProps {
  toolCalls: ToolCall[];
  /** Get confirmation state for a tool call ID — orchestrator is single source of truth */
  getConfirmation: (toolCallId: string) => ToolConfirmationState | undefined;
  /** Approve a pending confirmation */
  onApproveConfirmation: (toolCallId: string) => Promise<void>;
  /** Deny a pending confirmation */
  onDenyConfirmation: (toolCallId: string) => void;
  /** A reply is streaming: buttons wait until it ends */
  busy?: boolean;
}

/**
 * Container for multiple tool calls with stagger animation.
 * Automatically detects permission requests and renders InChatConfirmationCard.
 *
 * Confirmation state is always owned by `useToolOrchestrator` upstream and
 * flows in via props. This component is a pure presentation layer, it never
 * creates or mutates confirmation state, which prevents the duplicate-state
 * double-render bug where a local fallback hook would race with the
 * orchestrator's map.
 */
export function ToolCallList({
  toolCalls,
  getConfirmation,
  onApproveConfirmation,
  onDenyConfirmation,
  busy = false,
}: ToolCallListProps) {
  if (!toolCalls || toolCalls.length === 0) return null;

  return (
    <motion.div
      initial={false}
      animate="visible"
      variants={{
        hidden: { opacity: 0 },
        visible: {
          opacity: 1,
          transition: {
            staggerChildren: 0.08,
          },
        },
      }}
      className="space-y-2 mt-3"
    >
      {toolCalls.map((tc, index) => {
        // Getting the case form ready reads and changes nothing: the change's own card or row follows it.
        if (tc.tool === 'openCaseForm' && tc.status === 'success') return null;

        // Generate a stable key for this tool call
        const toolCallKey = `${tc.tool}-${index}`;

        // Check if this tool result contains a permission request
        const permissionRequest = tc.result
          ? extractPermissionRequest(tc.result)
          : null;

        // Get confirmation state (if any) from orchestrator
        const toolCallId = permissionRequest?.toolCallId || toolCallKey;
        const confirmation = getConfirmation(toolCallId);

        // Determine the confirmation status to display
        // If no confirmation state exists but we have a permission request, default to 'pending'
        // IMPORTANT: Also check tc.status - if the DB says 'success' or 'error', the tool already
        // executed and we should NOT show the pending confirmation (fixes page refresh issue)
        const confirmationStatus: ConfirmationStatus | null = confirmation
          ? confirmation.status
          : permissionRequest && tc.status === 'pending'
            ? 'pending'
            : null;

        return (
          <motion.div
            key={toolCallKey}
            variants={{
              hidden: { opacity: 0, y: 8 },
              visible: { opacity: 1, y: 0 },
            }}
            transition={springConfig}
          >
            <ToolCallWithConfirmation
              toolCall={tc}
              permissionRequest={permissionRequest}
              confirmationStatus={confirmationStatus}
              onApprove={() => onApproveConfirmation(toolCallId)}
              onDeny={() => onDenyConfirmation(toolCallId)}
              confirmationError={getConfirmationError(confirmation)}
              confirmation={confirmation}
              busy={busy}
            />
          </motion.div>
        );
      })}
    </motion.div>
  );
}

export type { ToolCall };

'use client';

/**
 * InChatConfirmationCard Component
 *
 * Permission confirmation card that appears inline in chat flow for action tools.
 * Users must approve/deny tool executions before they run.
 *
 * Design: the site's calm look
 * - 2px black borders
 * - Hard shadows (4px 4px 0px)
 * - JetBrains Mono for technical text
 * - Forest Green accent (#228B22)
 * - Motion animations (spring physics)
 *
 * States:
 * - pending: an amber left edge (red for a change that removes something)
 * - approved: confirmed; green left border, checkmark icon
 * - denied: Gray styling, X icon
 * - executing: Spinner, pulsing border
 * - done: Green styling, duration badge
 * - error: Red styling, error message
 */

import { useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { ArrowRightIcon, CheckIcon, CheckCircleIcon, CircleNotchIcon, MagnifyingGlassIcon as Search, WarningIcon as AlertTriangle, XIcon, XCircleIcon } from "@phosphor-icons/react";
import { cn } from '@/lib/utils';
import { springConfig } from '@/lib/motion';
import { Button } from '@/components/ui/button';
import {
  getToolColor,
  getToolDisplayName,
  TOOL_ICONS,
} from './tool-icons';
import type { ConfirmationStatus } from '@/lib/ai/tool-confirmation-types';
import type { ChangeLine } from '@/lib/ai/actionBase';
import type { DownloadLink } from '@/lib/cases/exportLink';
import { ResultDownload } from './ResultDownload';
import { isIdKey } from './tool-result-summary';

// Re-export for backwards compatibility
export type { ConfirmationStatus };

// ============================================================================
// Types
// ============================================================================

export interface InChatConfirmationCardProps {
  /** Tool identifier */
  toolName: string;
  /** Unique tool call ID */
  toolCallId: string;
  /** Tool arguments as key-value pairs */
  arguments: Record<string, unknown>;
  /** Human-readable description of what the tool will do */
  description: string;
  /** Whether this is a destructive action (delete, etc.) */
  isDestructive?: boolean;
  /** Current status of the confirmation/execution */
  status: ConfirmationStatus;
  /** Callback when user approves the action */
  onApprove: () => void;
  /** Callback when user denies the action */
  onDeny: () => void;
  /** Error message (shown when status is error) */
  error?: string;
  /** What the card changes, a line each, in plain words */
  changes?: ChangeLine[];
  /** It failed partway: some of it saved */
  partial?: boolean;
  /** Shown above the buttons, e.g. "This can't be undone." */
  warning?: string;
  /** After it ran: what was saved, read back by the server */
  resultMessage?: string;
  /** After it ran: the file it made */
  download?: DownloadLink | null;
  /** A reply is streaming: the buttons wait until it ends */
  busy?: boolean;
}

// ============================================================================
// Helper Components
// ============================================================================

/**
 * Renders the appropriate icon for a tool
 */
function ToolIcon({ tool, className }: { tool: string; className?: string }) {
  const IconComponent = TOOL_ICONS[tool] ?? Search;
  return <IconComponent className={className} />;
}

/**
 * Status icon component with animations
 */
function StatusIcon({ status }: { status: ConfirmationStatus }) {
  // No icon for pending - waiting for user action
  if (status === 'pending') return null;

  // Spinning loader for executing state
  if (status === 'executing') {
    return (
      <motion.div
        animate={{ rotate: 360 }}
        transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
        className="text-primary"
      >
        <CircleNotchIcon className="h-4 w-4" />
      </motion.div>
    );
  }

  // Spring animation config for result icons
  const springTransition = { type: 'spring' as const, stiffness: 500, damping: 25 };

  // Determine icon and color based on status
  const iconConfig = {
    approved: { Icon: CheckCircleIcon, className: 'text-primary ' },
    done: { Icon: CheckCircleIcon, className: 'text-primary ' },
    denied: { Icon: XCircleIcon, className: 'text-muted-foreground' },
    error: { Icon: XCircleIcon, className: 'text-destructive ' },
  }[status];

  if (!iconConfig) return null;

  const { Icon, className } = iconConfig;
  return (
    <motion.div
      initial={false}
      animate={{ scale: 1 }}
      transition={springTransition}
      className={className}
    >
      <Icon className="h-4 w-4" />
    </motion.div>
  );
}

/** A field's change: its old value struck through, an arrow, its new value boxed. A sentence reads as it is. */
function Change({ line }: { line: ChangeLine }) {
  if (typeof line === 'string') return <>{line}</>;
  return (
    <>
      <span className="block font-semibold">{line.label}</span>{" "}
      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-muted-foreground">
          <span className="sr-only">From </span>
          {line.was === null ? <span className="italic">not set</span> : <del className="decoration-2">{line.was}</del>}
        </span>{" "}
        <ArrowRightIcon weight="bold" aria-hidden="true" className="size-4 shrink-0" />{" "}
        <span className="border-2 border-border bg-card px-1.5 font-semibold">
          <span className="sr-only">to </span>
          {line.now ?? 'cleared'}
        </span>
      </span>
    </>
  );
}

/**
 * Format argument value for display
 */
function formatArgValue(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return value.length > 30 ? `${value.slice(0, 30)}...` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `[${value.length} items]`;
  if (typeof value === 'object') return '{...}';
  return String(value);
}

// ============================================================================
// Main Component
// ============================================================================

export function InChatConfirmationCard({
  toolName,
  toolCallId: _toolCallId,
  arguments: args,
  description,
  isDestructive = false,
  status,
  onApprove,
  onDeny,
  error,
  changes,
  partial = false,
  warning,
  resultMessage,
  download,
  busy = false,
}: InChatConfirmationCardProps) {
  const toolColor = getToolColor(toolName);
  const displayName = getToolDisplayName(toolName);
  // A card that lists its changes shows those instead of raw arguments.
  const argEntries = changes && changes.length > 0 ? [] : Object.entries(args).filter(([key]) => !isIdKey(key)).slice(0, 4);

  // Show buttons only in pending state
  const showButtons = status === 'pending';

  // Confirm and Cancel leave the card when pressed; focus moves to the line
  // that says what happened instead of dropping to the page.
  const statusRef = useRef<HTMLDivElement>(null);
  const answered = useRef(false);
  useEffect(() => {
    if (status !== 'pending' && answered.current) {
      answered.current = false;
      statusRef.current?.focus();
    }
  }, [status]);

  // One answer per card: the buttons stay on screen while the card leaves, and a second press there sent the
  // answer again. A card that comes back to pending can be answered afresh.
  const submitted = useRef(false);
  useEffect(() => {
    if (status === 'pending') submitted.current = false;
  }, [status]);
  const answer = (send: () => void) => {
    if (submitted.current) return;
    submitted.current = true;
    answered.current = true;
    send();
  };

  // Border styles by status
  // Status reads from the whole 2px outline, the site's own card language,
  // not a thick left bar.
  // A thick left edge in the state's colour (round 2, Oct 15 2026): amber while
  // it waits for your OK or runs, lime once done, red for a change that removes
  // something or that failed, grey when cancelled.
  const BORDER_STYLES: Record<ConfirmationStatus, string> = {
    pending: 'border-l-data-warn',
    approved: 'border-l-primary',
    done: 'border-l-primary',
    executing: 'border-l-data-warn',
    denied: 'border-l-muted-foreground opacity-60',
    error: 'border-l-destructive',
  };

  // Destructive pending state overrides default pending style
  const borderStyles = isDestructive && status === 'pending'
    ? 'border-l-destructive'
    : status === 'error' && partial
      ? 'border-l-data-warn'
      : BORDER_STYLES[status];

  return (
    <motion.div
      initial={false}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={springConfig}
      className={cn(
        // Base styles
        'relative overflow-hidden',
        'border-2 border-l-[6px] border-black',
        'bg-card shadow-hard',
        // Status-specific border
        borderStyles
      )}
    >
      <div className="p-4 space-y-3">
        {/* Header: icon, name, status */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {/* Tool Icon */}
            <div
              className={cn(
                'flex-shrink-0 p-1.5 border-2 border-border',
                isDestructive && status === 'pending'
                  ? 'text-destructive  bg-destructive/10 '
                  : toolColor
              )}
            >
              <ToolIcon tool={toolName} className="h-4 w-4" />
            </div>

            {/* Tool Name */}
            <span className="font-heading font-bold text-sm truncate">
              {displayName}
            </span>{" "}

            {/* Destructive warning icon */}
            {isDestructive && status === 'pending' && (
              <AlertTriangle className="h-4 w-4 text-destructive flex-shrink-0" />
            )}
          </div>

          {/* Status indicator */}
          <div className="flex items-center gap-2 flex-shrink-0">
            {status === 'error' && partial ? (
              <AlertTriangle aria-hidden="true" className="h-4 w-4 text-data-warn-ink" />
            ) : (
              <StatusIcon status={status} />
            )}
          </div>
        </div>

        {/* Arguments (mono font) */}
        {argEntries.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 px-2 py-1.5 bg-tint border-2 border-border">
            {argEntries.map(([key, value]) => (
              // An ID or URL has no spaces to wrap at: let it break anywhere
              // rather than run under the card's overflow-hidden edge.
              <span key={key} className="font-mono text-sm min-w-0 [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">{key}:</span>{' '}
                <span className="text-foreground" data-private>{formatArgValue(value)}</span>
              </span>
            ))}
          </div>
        )}

        {/* Description */}
        <p className="text-sm font-medium text-foreground leading-relaxed [overflow-wrap:anywhere]" data-private>
          {description}
        </p>

        {/* What changes, a line each */}
        {changes && changes.length > 0 && (
          <ul className="space-y-2 bg-tint px-3 py-2 text-sm text-foreground border-2 border-border" data-private>
            {changes.map((line, i) => (
              <li key={i} className="[overflow-wrap:anywhere]">
                <Change line={line} />{" "}
              </li>
            ))}
          </ul>
        )}

        {/* Warning (destructive cards) */}
        {warning && status === 'pending' && (
          <p className="flex items-start gap-2 border-2 border-destructive bg-destructive/10 px-3 py-2 text-sm text-foreground">
            <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-destructive" aria-hidden="true" />{" "}
            <span className="[overflow-wrap:anywhere]">{warning}</span>
          </p>
        )}

        {/* Error message */}
        <AnimatePresence initial={false}>
          {status === 'error' && error && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className={cn(
                'text-sm border-2 px-3 py-2 [overflow-wrap:anywhere]',
                partial ? 'border-data-warn bg-tint text-foreground' : 'border-destructive bg-destructive/10 text-destructive',
              )}
            >
              <span data-private>{error}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Status messages for non-pending states (focused after an answer) */}
        <div ref={statusRef} tabIndex={-1} role="status" className="focus:outline-none [overflow-wrap:anywhere]" data-private>
        <AnimatePresence initial={false}>
          {status === 'executing' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-sm text-muted-foreground italic"
            >
              Saving…
            </motion.div>
          )}
          {status === 'approved' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-sm text-primary-text font-medium"
            >
              Confirmed
            </motion.div>
          )}
          {status === 'denied' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-sm text-muted-foreground"
            >
              Cancelled. Nothing was changed.
            </motion.div>
          )}
          {status === 'done' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="text-sm text-primary-text font-medium"
            >
              {resultMessage || 'Done.'}
            </motion.div>
          )}
        </AnimatePresence>
        </div>

        {status === 'done' && download ? <ResultDownload link={download} /> : null}

        {/* Action buttons */}
        <AnimatePresence initial={false}>
          {showButtons && (
            <motion.div
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ delay: 0.1, ...springConfig }}
              className="flex items-center justify-end gap-2 pt-2 border-t border-border"
            >
              {busy && (
                <span className="mr-auto text-sm text-muted-foreground" role="status">
                  Waiting for the reply to finish
                </span>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => answer(onDeny)}
                disabled={busy}
                className="gap-1.5 h-11 md:pointer-fine:h-9 px-4"
              >
                <XIcon className="h-3.5 w-3.5" />
                Cancel
              </Button>
              <Button
                variant={isDestructive ? 'destructive' : 'default'}
                size="sm"
                onClick={() => answer(onApprove)}
                disabled={busy}
                className="gap-1.5 h-11 md:pointer-fine:h-9 px-4"
              >
                <CheckIcon className="h-3.5 w-3.5" />
                Confirm
              </Button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Status transition animation - scale pulse */}
      {(status === 'approved' || status === 'done') && (
        <motion.div
          initial={false}
          animate={{ scale: [1, 1.02, 1] }}
          transition={{ duration: 0.3 }}
          className="absolute inset-0 pointer-events-none"
        />
      )}
    </motion.div>
  );
}

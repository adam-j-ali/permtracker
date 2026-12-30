'use client';

import { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { motion, AnimatePresence } from 'motion/react';
import { ChatTextIcon } from "@phosphor-icons/react";
import { Button } from '@/components/ui/button';
import { type ActionMode } from './ActionModeToggle';
import { springConfig } from '@/lib/motion';
import { cn } from '@/lib/utils';
import type { ToolConfirmationState } from '@/lib/ai/tool-confirmation-types';
import type { DisplayMessage } from '@/hooks/useChatWithPersistence';
import { useClearOfControls } from '@/hooks/useClearOfControls';
import { whenIdle } from '@/lib/whenIdle';

// The panel (and the Markdown it draws answers with) is left off the first load: it's fetched once the page has settled,
// or as the bubble is pointed at, so it's there by the time it's pressed.
const loadPanel = () => import('./ChatPanel');
const ChatPanel = dynamic(() => loadPanel().then((m) => m.ChatPanel), { ssr: false });

interface ChatWidgetProps {
  messages?: DisplayMessage[];
  input?: string;
  onInputChange?: (value: string) => void;
  onSend?: () => void;
  onStop?: () => void;
  /** Try the failed turn again */
  onRetry?: () => void;
  /** Pick up a reply a cap cut short */
  onContinue?: () => void;
  /** The failed turn's error (its own text is shown) */
  error?: Error | null;
  status?: 'ready' | 'submitted' | 'streaming' | 'error';
  streamingContent?: string;
  onOpenHistory?: () => void;
  /** Current action mode for the chatbot */
  actionMode?: ActionMode;
  /** Callback when action mode changes */
  onActionModeChange?: (mode: ActionMode) => void;
  /** Whether the action mode toggle is loading */
  actionModeLoading?: boolean;
  /** Tool confirmation state from orchestrator (read-only) */
  confirmations?: ReadonlyMap<string, Readonly<ToolConfirmationState>>;
  /** Get confirmation for a tool call */
  getConfirmation?: (toolCallId: string) => ToolConfirmationState | undefined;
  /** Approve a pending confirmation */
  onApproveConfirmation?: (toolCallId: string) => Promise<void>;
  /** Deny a pending confirmation */
  onDenyConfirmation?: (toolCallId: string) => void;
  /** The saved conversation is still loading (passed through to ChatPanel). */
  historyLoading?: boolean;
  /** Set until the person agrees to the chat's AI providers' terms (ChatConsentCard). */
  consent?: { onAccept: () => Promise<unknown> };
  side?: 'waiting' | 'managing' | null;
  onAsk?: (question: string) => void;
  /** Summary metadata for the compaction divider (passed through to ChatPanel) */
  summaryMetadata?: {
    messageCountAtSummary: number;
    summary: string;
    facts?: string | null;
  };
}

export function ChatWidget({
  messages = [],
  input = '',
  onInputChange = () => {},
  onSend = () => {},
  onStop,
  onRetry,
  onContinue,
  error,
  status = 'ready',
  streamingContent,
  onOpenHistory,
  actionMode = 'confirm',
  onActionModeChange,
  actionModeLoading = false,
  confirmations,
  getConfirmation,
  onApproveConfirmation,
  onDenyConfirmation,
  summaryMetadata,
  historyLoading = false,
  consent,
  side,
  onAsk,
}: ChatWidgetProps) {
  const [isOpen, setIsOpen] = useState(false);
  // Focus goes back to the bubble when the panel closes (the bubble is
  // unmounted while it's open, so focus had dropped to the page).
  const bubbleRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const corner = useRef<HTMLDivElement>(null);
  const lift = useClearOfControls(corner);
  useEffect(() => {
    if (isOpen) wasOpen.current = true;
    else if (wasOpen.current) bubbleRef.current?.focus();
  }, [isOpen]);

  useEffect(() => whenIdle(() => void loadPanel()), []);

  // Listen for external open requests (e.g. from onboarding checklist)
  useEffect(() => {
    const handleOpen = () => setIsOpen(true);
    window.addEventListener('open-chat-widget', handleOpen);
    return () => window.removeEventListener('open-chat-widget', handleOpen);
  }, []);

  return (
    <>
      {/* Floating Bubble. initial={false}: the bubble present at page load
          renders in place. Its scale(0) start shipped in the server HTML, so
          the bubble was invisible until the scripts ran and then popped in;
          it still scales in and out when the chat panel closes and opens. */}
      <AnimatePresence initial={false}>
        {!isOpen && (
          <motion.div
            ref={corner}
            initial={{ opacity: 0, scale: 0 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0 }}
            transition={springConfig}
            // Anchored to the corner, lifted over a bottom bar when one shows
            // (--bottom-bar-h, published by usePublishBottomBar). z-40 keeps
            // dialogs, menus and the phone nav (z-50) drawn over it.
            className="fixed right-[calc(1rem_+_env(safe-area-inset-right,0px))] bottom-[calc(var(--bottom-bar-h,0px)_+_1rem_+_env(safe-area-inset-bottom,0px))] z-40 transition-[bottom] duration-150 motion-reduce:transition-none md:right-[calc(1.5rem_+_env(safe-area-inset-right,0px))] md:bottom-[calc(var(--bottom-bar-h,0px)_+_1.5rem_+_env(safe-area-inset-bottom,0px))]"
          >
            {/* It steps up rather than rest on a control, like a form's Save button in the same corner. */}
            <div
              data-tour="chat-bubble"
              style={{ translate: `0 ${-lift}px` }}
              className="transition-[translate] duration-150 motion-reduce:transition-none"
            >
              <Button
                ref={bubbleRef}
                onClick={() => setIsOpen(true)}
                onPointerEnter={() => void loadPanel()}
                onFocus={() => void loadPanel()}
                size="lg"
                className={cn(
                  'h-14 w-14 p-0',
                  'bg-primary hover:bg-primary-hover',
                  'border-2 border-black shadow-hard',
                  'transition-[transform,box-shadow] duration-150',
                  'hover:shadow-hard-lg active:shadow-hard-sm'
                )}
                aria-label="Open chat"
              >
                <ChatTextIcon className="h-6 w-6" />
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Chat Panel */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <ChatPanel
            messages={messages}
            input={input}
            onInputChange={onInputChange}
            onSend={onSend}
            onStop={onStop}
            onRetry={onRetry}
            onContinue={onContinue}
            error={error}
            onClose={() => setIsOpen(false)}
            status={status}
            streamingContent={streamingContent}
            onOpenHistory={onOpenHistory}
            actionMode={actionMode}
            onActionModeChange={onActionModeChange}
            actionModeLoading={actionModeLoading}
            confirmations={confirmations}
            getConfirmation={getConfirmation}
            onApproveConfirmation={onApproveConfirmation}
            onDenyConfirmation={onDenyConfirmation}
            summaryMetadata={summaryMetadata}
            historyLoading={historyLoading}
            consent={consent}
            side={side}
            onAsk={onAsk}
          />
        )}
      </AnimatePresence>
    </>
  );
}

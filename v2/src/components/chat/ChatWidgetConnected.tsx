"use client";

// DECLARED, not inherited. This module uses useState, so it is a client module
// in every sense. Without the annotation it works only while every path to
// it crosses somebody else's `"use client"` boundary first: move a boundary
// anywhere above it and this lands on the server, where the API does not
// exist. See lib/ai/page-context.tsx for the failure that causes.

/**
 * ChatWidgetConnected Component
 *
 * Fully connected chat widget with:
 * - AI SDK streaming
 * - Convex persistence
 * - History access
 * - Mobile responsiveness
 * - Action mode toggle (off/confirm/auto)
 * - Tool orchestration (navigation + confirmations)
 *
 * @module components/chat/ChatWidgetConnected
 */

'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useQuery, useMutation } from 'convex/react';
import { useAuthToken } from '@convex-dev/auth/react';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { ChatWidget } from './ChatWidget';
import { ToolTraceContext } from './ToolTrace';
import { type ActionMode } from './ActionModeToggle';
import { useChatWithPersistence } from '@/hooks/useChatWithPersistence';
import { useToolOrchestrator } from '@/hooks/useToolOrchestrator';
import { useCaseDeletedToast } from '@/hooks/useCaseDeletedToast';
import { useAuthContext } from '@/lib/contexts/AuthContext';
import { useAdminAuth } from '@/lib/admin/adminAuth';
import { usePageContext } from '@/lib/ai/page-context';
import { useOnboardingOptional } from '@/components/onboarding/OnboardingProvider';
import { hasAssistant } from '@convex/lib/audience';
import { captureError } from '@/lib/sentry';
import { readOpenChat, signInOf, writeOpenChat } from '@/lib/chat/openChat';
import { handleOperationError } from '@/lib/errors';

// The history drawer is fetched and mounted on its first opening, and stays for its closing slide.
const ChatHistory = dynamic(() => import('./ChatHistory').then((m) => m.ChatHistory), { ssr: false });

/** The assistant, on the side that has it (hasAssistant). Nothing shows until the side is read, so it never flashes. */
export function ChatWidgetConnected() {
  return hasAssistant(useOnboardingOptional()?.side) ? <ConnectedWidget /> : null;
}

function ConnectedWidget() {
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyUsed, setHistoryUsed] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const [actionModeLoading, setActionModeLoading] = useState(false);
  const { isSigningOut } = useAuthContext();

  const side = useOnboardingOptional()?.side ?? null;
  const { isAdmin } = useAdminAuth();

  // Get current page context for AI awareness
  const pageContext = usePageContext();

  // The chat open in this sign-in, which a reload resumes; a new sign-in starts fresh (lib/chat/openChat.ts).
  const signIn = signInOf(useAuthToken());

  // Get current action mode from user profile
  const actionMode = useQuery(
    api.users.getActionMode,
    isSigningOut ? 'skip' : {}
  ) as ActionMode | undefined;

  // Mutation to update action mode
  const updateActionMode = useMutation(api.users.updateActionMode);

  // The chat's one-time "I agree" (Privacy Policy section 6). Until it's given the card replaces the message box; a
  // read still loading shows the box, and the server refuses a message sent before the yes.
  const chatConsent = useQuery(api.users.getAiChatConsent, isSigningOut ? 'skip' : {});
  const acceptAiChat = useMutation(api.users.acceptAiChat);

  // Mutation to persist tool execution results (for page refresh resilience)
  const updateToolCallResult = useMutation(api.conversationMessages.updateToolCallResult);

  // Handle action mode change with optimistic update
  const handleActionModeChange = useCallback(
    async (newMode: ActionMode) => {
      setActionModeLoading(true);
      try {
        await updateActionMode({ actionMode: newMode });
      } catch (error) {
        handleOperationError(error, { userMessage: "Couldn’t change what the assistant may do. Try again." });
      } finally {
        setActionModeLoading(false);
      }
    },
    [updateActionMode]
  );

  const {
    conversationId,
    conversation,
    messages,
    input,
    status,
    error,
    streamingContent,
    historyLoading,
    setInput,
    handleSend,
    startNewConversation,
    selectConversation,
    sendContinuation,
    stop,
    retry,
    continueReply,
    ask,
  } = useChatWithPersistence({
    actionMode: actionMode,
    pageContext: pageContext,
  });

  // Callback to persist tool execution results to Convex
  // This ensures confirmations don’t reappear after page refresh
  const handlePersistToolResult = useCallback(
    async (
      toolCallId: string,
      result: string,
      status: 'success' | 'error'
    ): Promise<void> => {
      // Need a conversationId to update the message
      if (!conversationId) {
        console.warn('[ChatWidget] Cannot persist tool result: no conversationId');
        return;
      }

      try {
        const success = await updateToolCallResult({
          conversationId,
          toolCallId,
          result,
          status,
        });

        if (!success) {
          console.warn('[ChatWidget] Tool result persistence returned false - tool call not found in DB. This may be a timing issue.');
        }
      } catch (err) {
        // Log but don’t throw - persistence is best-effort
        console.error('[ChatWidget] Failed to persist tool result:', err);
        captureError(err);
      }
    },
    [conversationId, updateToolCallResult]
  );

  // A cancelled card is cancelled on the server too (convex/chatConfirmations.ts).
  const cancelConfirmationMutation = useMutation(api.chatConfirmations.cancel);
  const handleCancelConfirmation = useCallback(
    async (toolCallId: string): Promise<void> => {
      await cancelConfirmationMutation({ toolCallId });
    },
    [cancelConfirmationMutation]
  );

  // Memoize orchestrator messages to prevent unnecessary re-renders
  const orchestratorMessages = useMemo(() => messages.map(m => ({
    id: m.id,
    role: m.role,
    content: m.content,
    isStreaming: m.isStreaming,
    isLive: m.isLive,
    toolCalls: m.toolCalls,
  })), [messages]);

  // The same message with Undo as a delete on the case page or in the list.
  const sayDeleted = useCaseDeletedToast();
  const handleCasesDeleted = useCallback((ids: string[]) => sayDeleted(ids as Id<'cases'>[]), [sayDeleted]);

  // Tool orchestrator - handles navigation and confirmations
  const {
    confirmations,
    getConfirmation,
    approveConfirmation,
    denyConfirmation,
    clearConfirmations,
  } = useToolOrchestrator({
    messages: orchestratorMessages,
    status,
    sendMessage: sendContinuation,
    onPersistResult: handlePersistToolResult,
    onCancel: handleCancelConfirmation,
    onCasesDeleted: handleCasesDeleted,
  });

  // Clear confirmations when conversation changes
  useEffect(() => {
    clearConfirmations();
  }, [conversationId, clearConfirmations]);

  // Resume this sign-in's open chat once, then remember whichever is open.
  useEffect(() => {
    if (isInitialized || !signIn) return;
    const open = readOpenChat(signIn) as typeof conversationId;
    if (open && !conversationId) selectConversation(open);
    setIsInitialized(true);
  }, [isInitialized, signIn, conversationId, selectConversation]);

  useEffect(() => {
    if (isInitialized && signIn) writeOpenChat(signIn, conversationId);
  }, [isInitialized, signIn, conversationId]);

  // Auto-complete "try_assistant" checklist item when user sends first message
  const onboarding = useOnboardingOptional();
  const hasMarkedAssistant = useRef(false);
  useEffect(() => {
    if (hasMarkedAssistant.current) return;
    if (!onboarding || onboarding.isChecklistDismissed) return;
    if (onboarding.completedChecklistItems.includes('try_assistant')) return;
    const hasUserMessage = messages.some((m) => m.role === 'user');
    if (hasUserMessage) {
      onboarding.completeChecklistItem('try_assistant').then(() => {
        hasMarkedAssistant.current = true;
      }).catch((error) => {
        console.error("Failed to mark try_assistant checklist item:", error);
        captureError(error);
      });
    }
  }, [messages, onboarding]);

  return (
    <ToolTraceContext value={isAdmin}>
      <ChatWidget
        consent={chatConsent && !chatConsent.accepted ? { onAccept: () => acceptAiChat({}) } : undefined}
        side={side}
        onAsk={ask}
        messages={messages}
        input={input}
        onInputChange={setInput}
        onSend={handleSend}
        onStop={stop}
        onRetry={retry}
        onContinue={continueReply}
        error={error}
        status={status}
        streamingContent={streamingContent}
        onOpenHistory={() => {
          setHistoryUsed(true);
          setIsHistoryOpen(true);
        }}
        actionMode={actionMode ?? 'confirm'}
        onActionModeChange={handleActionModeChange}
        actionModeLoading={actionModeLoading || actionMode === undefined}
        // Tool confirmation handlers from orchestrator
        confirmations={confirmations}
        getConfirmation={getConfirmation}
        onApproveConfirmation={approveConfirmation}
        onDenyConfirmation={denyConfirmation}
        historyLoading={historyLoading}
        summaryMetadata={
          conversation?.summary && conversation.summary.messageCountAtSummary > 0
            ? {
                messageCountAtSummary: conversation.summary.messageCountAtSummary,
                summary: conversation.summary.content,
                facts: conversation.summary.facts ?? null,
              }
            : undefined
        }
      />

      {historyUsed ? (
        <ChatHistory
          isOpen={isHistoryOpen}
          onClose={() => setIsHistoryOpen(false)}
          currentConversationId={conversationId}
          onSelectConversation={selectConversation}
          onNewConversation={startNewConversation}
        />
      ) : null}
    </ToolTraceContext>
  );
}

"use client";

import { useUnsavedEdit } from "@/components/cases/detail/UnsavedEdits";
import { useState, useRef, useCallback, useEffect, useMemo, type CSSProperties } from "react";
import { CalendarDotsIcon, CaretLeftIcon, CaretRightIcon, ChatCircleIcon, CheckCircleIcon, PaperPlaneTiltIcon as Send, PencilIcon, TagIcon, TrashIcon as Trash2, XIcon } from "@phosphor-icons/react";
import {
  NOTE_CATEGORY_LABELS,
  NOTE_PRIORITIES,
  NOTE_CATEGORIES,
  generateNoteId,
  type NoteEntry,
  type NoteCategory,
  type NotePriority,
} from "@/lib/forms/case-form-schema";

interface NotesTabProps {
  notes: NoteEntry[];
  onUpdateNotes?: (notes: NoteEntry[]) => void | Promise<void>;
}

const ITEMS_PER_PAGE = 10;

/** A select at the controls' height (44px), 16px on a phone so iOS doesn't zoom in. */
const SELECT = FIELD_BOX;

/** A note's first words, to name the buttons that act on it. */
function noteName(content: string): string {
  const line = content.trim().split("\n")[0] ?? "";
  return line.length > 60 ? `${line.slice(0, 59)}…` : line;
}

import { fmtTimestamp } from "./case-detail-utils";
import { CharLimit, CharLimitNote, useCharLimit } from "@/components/ui/char-limit";
import { NOTES_PER_CASE_MAX, liveNotes, notesLimitMessage } from "@/components/forms/notesLimit";
import { ChoiceRow } from "@/components/ui/choice-row";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog";
import { longDate } from "@convex/lib/months";
import { FIELD_BOX } from "@/lib/fieldBox";

const PRIORITY_LABELS: Record<NotePriority, string> = {
  high: "High",
  medium: "Medium",
  low: "Low",
};

const BADGE_BASE_STYLE: CSSProperties = {
  fontWeight: 700,
  border: "3px solid",
  display: "inline-flex",
  alignItems: "center",
  lineHeight: 1,
  whiteSpace: "nowrap",
};

function PriorityBadge({ priority }: { priority: NotePriority }) {
  return (
    <span className={`b-priority-${priority}`} style={BADGE_BASE_STYLE}>
      {priority}
    </span>
  );
}

function CategoryBadge({ category }: { category: NoteCategory }) {
  return (
    <span className="b-category" style={BADGE_BASE_STYLE}>
      {NOTE_CATEGORY_LABELS[category] || category}
    </span>
  );
}

export function NotesTab({ notes, onUpdateNotes }: NotesTabProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingContent, setEditingContent] = useState("");
  const [isEditing, setIsEditing] = useState(false);
  const [page, setPage] = useState(0);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);

  // New note input state
  const [newContent, setNewContent] = useState("");
  const newNoteLimit = useCharLimit(5000, newContent);
  const [newPriority, setNewPriority] = useState<NotePriority>("medium");
  const [newCategory, setNewCategory] = useState<NoteCategory>("other");
  const [newDueDate, setNewDueDate] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [filterCategory, setFilterCategory] = useState<NoteCategory | "all">("all");
  const newTextareaRef = useRef<HTMLTextAreaElement>(null);

  const isMac = typeof navigator !== "undefined" && navigator.platform?.toLowerCase().includes("mac");
  const shortcutKey = isMac ? "Cmd" : "Ctrl";
  // A phone or tablet has no such keys to press: the shortcut is named only where a mouse is the pointer.
  const hasKeys = typeof window === "undefined" || window.matchMedia?.("(pointer: fine)").matches !== false;

  // Filter out deleted notes, then sort: pending first, then done; within each group, newest first
  const visibleNotes = useMemo(() => {
    const statusOrder = { pending: 0, done: 1, deleted: 2 } as const;
    return [...notes]
      .filter((n) => n.status !== "deleted")
      .filter((n) => filterCategory === "all" || n.category === filterCategory)
      .sort((a, b) => {
        const aOrder = statusOrder[a.status] ?? 2;
        const bOrder = statusOrder[b.status] ?? 2;
        if (aOrder !== bOrder) return aOrder - bOrder;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });
  }, [notes, filterCategory]);

  const totalPages = Math.ceil(visibleNotes.length / ITEMS_PER_PAGE);
  const pagedNotes = visibleNotes.slice(page * ITEMS_PER_PAGE, (page + 1) * ITEMS_PER_PAGE);

  const selectedNote = selectedId ? visibleNotes.find((n) => n.id === selectedId) || null : null;
  const isOpen = selectedNote !== null;

  // Reset page if it’s out of bounds after delete
  useEffect(() => {
    if (page > 0 && page >= totalPages) {
      setPage(Math.max(0, totalPages - 1));
    }
  }, [page, totalPages]);

  useUnsavedEdit(newContent.trim() !== "" || newDueDate !== "" || (isEditing && selectedNote !== null && editingContent !== selectedNote.content));

  const selectedIdx = visibleNotes.findIndex((n) => n.id === selectedId);

  // The preview's arrows step through the list as it's shown, and the list turns to the page they land on.
  // Paging and filtering never move the selection, so they never fight it.
  function navNote(dir: number) {
    if (selectedIdx < 0) return;
    const next = selectedIdx + dir;
    const target = visibleNotes[next];
    if (next < 0 || !target) return;
    setSelectedId(target.id);
    setIsEditing(false);
    setPage(Math.floor(next / ITEMS_PER_PAGE));
  }


  // Below 768px the preview replaces the list, so the row that opened it is gone and focus falls to the page:
  // it goes to the preview's Close button, and closing hands it back to the row.
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selectedId && document.activeElement === document.body) closeRef.current?.focus();
  }, [selectedId]);

  function closePreview() {
    const opened = selectedId;
    setSelectedId(null);
    setIsEditing(false);
    setTimeout(() => document.querySelector<HTMLElement>(`[data-row="${opened}"]`)?.focus(), 0);
  }

  const startEdit = useCallback(() => {
    if (!selectedNote || !onUpdateNotes) return;
    setEditingContent(selectedNote.content);
    setIsEditing(true);
    setTimeout(() => editTextareaRef.current?.focus(), 0);
  }, [selectedNote, onUpdateNotes]);

  const saveEdit = useCallback(async () => {
    if (!selectedNote || !onUpdateNotes) return;
    const trimmed = editingContent.trim();
    if (!trimmed) return;
    try {
      await onUpdateNotes(
        notes.map((n) => n.id === selectedNote.id ? { ...n, content: trimmed } : n)
      );
      setIsEditing(false);
    } catch {
      // Parent handler (handleUpdateNotes) already calls handleOperationError
    }
  }, [selectedNote, editingContent, notes, onUpdateNotes]);

  const cancelEdit = useCallback(() => {
    setIsEditing(false);
    setEditingContent("");
  }, []);

  // A deleted note is gone for good, so the trash buttons only ask; the dialog's Delete does it.
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  // The dialog has no trigger of its own, so focus goes back by hand to the button that opened it, or to the filter
  // when that button went with the deleted row.
  const deleteOpener = useRef<HTMLElement | null>(null);
  const filterRef = useRef<HTMLSelectElement>(null);
  const askDelete = (id: string, opener?: HTMLElement | null) => {
    deleteOpener.current = opener ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setConfirmDeleteId(id);
  };
  const returnFocus = (e: Event) => {
    e.preventDefault();
    const el = deleteOpener.current;
    (el?.isConnected ? el : filterRef.current)?.focus();
  };
  const [deleting, setDeleting] = useState(false);
  const deleteNote = useCallback(async (noteId: string) => {
    if (!onUpdateNotes) return;
    setDeleting(true);
    try {
      await onUpdateNotes(
        liveNotes(notes).filter((n) => n.id !== noteId)
      );
      if (selectedId === noteId) {
        setSelectedId(null);
        setIsEditing(false);
      }
    } catch {
      // Parent handler already calls handleOperationError
    } finally {
      setDeleting(false);
      setConfirmDeleteId(null);
    }
  }, [notes, onUpdateNotes, selectedId]);

  const toggleDone = useCallback(async (noteId: string) => {
    if (!onUpdateNotes) return;
    try {
      await onUpdateNotes(
        notes.map((n) => n.id === noteId ? { ...n, status: n.status === "done" ? "pending" as const : "done" as const } : n)
      );
    } catch {
      // Parent handler already calls handleOperationError
    }
  }, [notes, onUpdateNotes]);

  // Add new note
  const handleAddNote = useCallback(async () => {
    if (!onUpdateNotes) return;
    const content = newContent.trim();
    const live = liveNotes(notes);
    if (!content || live.length >= NOTES_PER_CASE_MAX) return;

    const newNote: NoteEntry = {
      id: generateNoteId(),
      content,
      createdAt: Date.now(),
      status: "pending",
      priority: newPriority,
      category: newCategory,
      ...(newDueDate ? { dueDate: newDueDate } : {}),
    };

    try {
      await onUpdateNotes([...live, newNote]);
      setNewContent("");
      setNewDueDate("");
      setShowOptions(false);
      newTextareaRef.current?.focus();
    } catch {
      // Parent handler already calls handleOperationError
    }
  }, [onUpdateNotes, newContent, newPriority, newCategory, newDueDate, notes]);

  const handleNewNoteKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        e.preventDefault();
        handleAddNote();
      }
    },
    [handleAddNote]
  );

  return (
    <div className="space-y-6">
      <div>
        <div className="detail-card" style={{ overflow: "hidden" }}>
          <div className="detail-card-head" style={{ gap: 8 }}>
            <h2 className="flex items-center gap-1.5">
              <ChatCircleIcon className="h-3.5 w-3.5" />
              Case notes
            </h2>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <label className="sr-only" htmlFor="notes-filter">Show</label>
              <select
                ref={filterRef}
                id="notes-filter"
                value={filterCategory}
                onChange={(e) => { setFilterCategory(e.target.value as NoteCategory | "all"); setPage(0); }}
                className={SELECT}
              >
                <option value="all">All</option>
                {NOTE_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{NOTE_CATEGORY_LABELS[c]}</option>
                ))}
              </select>
              <span
                style={{
                  fontSize: "0.875rem",
                  background: "var(--card)",
                  border: "1px solid var(--border)",
                  padding: "1px 8px",
                  color: "var(--foreground)",
                }}
              >
                {visibleNotes.length}
              </span>
            </div>
          </div>
          <div className={`split-wrap${isOpen ? " preview-open" : ""}`}>
            <div className="split-list">
              {pagedNotes.length > 0 ? (
                <div className="scroll-list">
                  {pagedNotes.map((note) => {
                    const isDone = note.status === "done";
                    const isSelected = note.id === selectedId;
                    const bodyId = `note-${note.id}-body`;
                    return (
                      <div
                        key={note.id}
                        className={`note relative${isDone ? " note-done" : ""}${isSelected ? " selected" : ""}`}
                      >
                        {/* The row's one button, over the whole row and named by the note's text, so a keyboard opens it too. */}
                        <button
                          type="button"
                          data-row={note.id}
                          aria-labelledby={bodyId}
                          aria-current={isSelected ? "true" : undefined}
                          onClick={() => { setSelectedId(note.id); setIsEditing(false); }}
                          className="absolute inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        />
                        <div className="note-top">
                          <div className="note-badges">
                            {note.priority && <PriorityBadge priority={note.priority} />}
                            {note.category && <CategoryBadge category={note.category} />}
                          </div>
                          <div className="note-actions relative z-10">
                            <span className="note-when">{fmtTimestamp(note.createdAt)}</span>
                            <button
                              type="button"
                              className="icon-btn icon-btn-danger"
                              title="Delete note"
                              aria-label={`Delete note: ${noteName(note.content)}`}
                              disabled={!onUpdateNotes}
                              style={{ color: "var(--destructive)", padding: 4, opacity: onUpdateNotes ? 1 : 0.5 }}
                              onClick={(e) => askDelete(note.id, e.currentTarget)}
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <div id={bodyId} className="note-body" title={note.content} data-private>{note.content}</div>
                        {note.dueDate && <div className="note-due">Due: {note.dueDate}</div>}
                      </div>
                    );
                  })}
                </div>
              ) : visibleNotes.length === 0 ? (
                <div className="detail-empty-state" style={{ padding: "32px 20px" }}>
                  <ChatCircleIcon className="h-8 w-8 mx-auto mb-3 text-muted-foreground opacity-50" />
                  <div className="detail-empty-state-title">No notes</div>
                  <div className="detail-empty-state-desc">Add a note below to get started.</div>
                </div>
              ) : null}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="pagination-bar">
                  <button type="button" onClick={() => setPage((p) => p - 1)} disabled={page === 0} aria-label="Previous page">
                    <CaretLeftIcon className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <span>{page + 1} / {totalPages}</span>
                  <button type="button" onClick={() => setPage((p) => p + 1)} disabled={page >= totalPages - 1} aria-label="Next page">
                    <CaretRightIcon className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
            <div className="split-preview">
              {selectedNote && (
                <div className="split-preview-inner">
                  {/* Nav */}
                  <div className="preview-nav">
                    <div className="preview-nav-btns">
                      <button type="button" className="icon-btn" onClick={() => navNote(-1)} disabled={selectedIdx <= 0} title="Previous" aria-label="Previous note">
                        <CaretLeftIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button type="button" className="icon-btn" onClick={() => navNote(1)} disabled={selectedIdx >= visibleNotes.length - 1} title="Next" aria-label="Next note">
                        <CaretRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <button ref={closeRef} type="button" className="icon-btn" onClick={closePreview} title="Close" aria-label="Close the note">
                      <XIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Meta badges */}
                  <div className="preview-meta">
                    {selectedNote.priority && <PriorityBadge priority={selectedNote.priority} />}
                    {selectedNote.category && <CategoryBadge category={selectedNote.category} />}
                    <span>
                      {selectedNote.status === "done" ? (
                        <span style={{ color: "var(--primary-text)", fontWeight: 700 }}>Complete</span>
                      ) : (
                        <span style={{ color: "var(--data-warn-ink)", fontWeight: 700 }}>Pending</span>
                      )}
                    </span>
                  </div>

                  {/* Created date */}
                  <div className="preview-date" style={{ fontSize: "0.875rem", marginBottom: 16 }}>
                    Created: {fmtTimestamp(selectedNote.createdAt)}
                  </div>

                  {/* Body */}
                  {isEditing ? (
                    <div style={{ marginBottom: 12 }}>
                      <CharLimit max={5000}>
                        <textarea
                          ref={editTextareaRef}
                          data-private
                      placeholder="Edit the note…"
                          aria-label="Note text"
                          value={editingContent}
                          onChange={(e) => setEditingContent(e.target.value)}
                          onKeyDown={(e) => {
                            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") { e.preventDefault(); saveEdit(); }
                            if (e.key === "Escape") { e.preventDefault(); cancelEdit(); }
                          }}
                          rows={6}
                          style={{
                            width: "100%",
                            fontSize: "0.95rem",
                            lineHeight: 1.7,
                            padding: "8px 12px",
                            border: "3px solid var(--primary)",
                            background: "var(--background)",
                            color: "var(--foreground)",
                            resize: "vertical",
                            fontFamily: "inherit",
                          }}
                        />
                      </CharLimit>
                      <div style={{ display: "flex", gap: 8, marginTop: 8, alignItems: "center" }}>
                        <button
                          className="icon-btn"
                          style={{ width: "auto", padding: "4px 12px", background: "var(--primary)", color: "var(--primary-foreground)", fontWeight: 700 }}
                          onClick={saveEdit}
                          disabled={!editingContent.trim()}
                        >
                          Save
                        </button>
                        <button className="icon-btn" style={{ width: "auto", padding: "4px 12px" }} onClick={cancelEdit}>
                          Cancel
                        </button>
                        {hasKeys ? (
                          <span style={{ fontSize: "0.875rem", color: "var(--muted-foreground)" }}>
                            {shortcutKey}+Enter to save, Esc to cancel
                          </span>
                        ) : null}
                      </div>
                    </div>
                  ) : (
                    <div
                      className="preview-body max-h-[400px] overflow-y-auto"
                      data-private
                      style={{ fontSize: "1rem", lineHeight: 1.7, cursor: onUpdateNotes ? "pointer" : "default" }}
                      title={onUpdateNotes ? "Click to edit" : undefined}
                      onClick={onUpdateNotes ? startEdit : undefined}
                    >
                      {selectedNote.content}
                    </div>
                  )}

                  {/* Due date box */}
                  {selectedNote.dueDate && (
                    <div style={{ marginTop: 16, padding: "12px 16px", border: "1px solid var(--border)", background: "var(--muted)" }}>
                      <span className="preview-date" style={{ fontSize: "0.875rem", }}>Due date</span>
                      <div style={{ fontWeight: 700, marginTop: 4 }}>{longDate(selectedNote.dueDate) ?? selectedNote.dueDate}</div>
                    </div>
                  )}

                  {/* Actions */}
                  <div style={{ display: "flex", gap: 8, marginTop: 24, flexWrap: "wrap" }}>
                    <button
                      className="icon-btn"
                      style={{ width: "auto", padding: "4px 12px", gap: 6, display: "flex", alignItems: "center" }}
                      disabled={!onUpdateNotes}
                      onClick={() => toggleDone(selectedNote.id)}
                    >
                      <CheckCircleIcon className="h-3.5 w-3.5" />
                      {selectedNote.status === "done" ? "Mark pending" : "Mark done"}
                    </button>
                    <button
                      className="icon-btn"
                      style={{ width: "auto", padding: "4px 12px", gap: 6, display: "flex", alignItems: "center" }}
                      disabled={!onUpdateNotes}
                      onClick={startEdit}
                    >
                      <PencilIcon className="h-3.5 w-3.5" /> Edit
                    </button>
                    <button
                      className="icon-btn icon-btn-danger"
                      style={{ width: "auto", padding: "4px 12px", gap: 6, display: "flex", alignItems: "center", color: "var(--destructive)" }}
                      disabled={!onUpdateNotes}
                      onClick={(e) => askDelete(selectedNote.id, e.currentTarget)}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Delete
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Note input area */}
          {onUpdateNotes ? (
            <div className="note-input-area">
              <div className="note-input-combo">
                <textarea
                  ref={newTextareaRef}
                  data-private
                  {...newNoteLimit.fieldProps}
                  className="note-input"
                  placeholder={hasKeys ? `Add a case note... (${shortcutKey}+Enter)` : "Add a case note..."}
                  aria-label="New note"
                  value={newContent}
                  onChange={(e) => {
                    setNewContent(e.target.value);
                    if (e.target.value && !showOptions) setShowOptions(true);
                  }}
                  onKeyDown={handleNewNoteKeyDown}
                  rows={2}
                  style={{
                    resize: "none",
                    minHeight: 44,
                    fontFamily: "inherit",
                    fontSize: "0.875rem",
                  }}
                />
                <button
                  className="note-send-btn"
                  disabled={!newContent.trim() || liveNotes(notes).length >= NOTES_PER_CASE_MAX}
                  onClick={handleAddNote}
                  aria-label="Add note"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
              <div className={newNoteLimit.message || notesLimitMessage(liveNotes(notes).length) ? "px-5 pb-3" : undefined}>
                <CharLimitNote
                  id={newNoteLimit.id}
                  message={newNoteLimit.message}
                  full={newNoteLimit.full}
                  className="mt-0"
                />
                {notesLimitMessage(liveNotes(notes).length) && (
                  <p className="text-sm font-semibold text-foreground" role="status">
                    {notesLimitMessage(liveNotes(notes).length)}
                  </p>
                )}
              </div>

              {/* Priority, Category, Due Date selectors */}
              {showOptions && (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 8,
                    padding: "8px 12px",
                    borderTop: "1px solid var(--border)",
                    background: "var(--muted)",
                    alignItems: "center",
                  }}
                >
                  {/* Priority: three choices, one tap each (a 26px select had been the smallest target on the page). */}
                  <ChoiceRow
                    className="flex flex-wrap items-center gap-2"
                    label="Priority"
                    labelClassName="text-sm text-muted-foreground"
                    rowClassName="mt-0 gap-1"
                    options={NOTE_PRIORITIES.map((p) => ({ value: p, label: PRIORITY_LABELS[p] }))}
                    value={newPriority}
                    onChange={setNewPriority}
                  />{" "}

                  {/* Category */}
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <TagIcon className="h-3 w-3" style={{ color: "var(--muted-foreground)" }} aria-hidden="true" />
                    <label className="sr-only" htmlFor="new-note-category">Category</label>
                    <select
                      id="new-note-category"
                      value={newCategory}
                      onChange={(e) => setNewCategory(e.target.value as NoteCategory)}
                      className={SELECT}
                    >
                      {NOTE_CATEGORIES.map((c) => (
                        <option key={c} value={c}>{NOTE_CATEGORY_LABELS[c]}</option>
                      ))}
                    </select>
                  </div>

                  {/* Due Date */}
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <CalendarDotsIcon className="h-3 w-3" style={{ color: "var(--muted-foreground)" }} aria-hidden="true" />
                    <label className="sr-only" htmlFor="new-note-due">Due date</label>
                    {/* A flex item defaults to `min-width: auto`, so it will not shrink below its intrinsic width.
                        WebKit's intrinsic width for a date control is wider than Blink's, so without min-w-0 the
                        field overflows this row on iPhone while measuring correctly on a desktop. */}
                    <input
                      id="new-note-due"
                      type="date"
                      value={newDueDate}
                      onChange={(e) => setNewDueDate(e.target.value)}
                      className="min-h-11 min-w-0 border-2 border-input bg-card px-2 text-base md:pointer-fine:text-sm font-semibold text-foreground"
                    />
                    {newDueDate && (
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => setNewDueDate("")}
                        title="Clear due date"
                        aria-label="Clear due date"
                      >
                        <XIcon className="h-3 w-3" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                </div>
              )}
            </div>
          ) : (
            <div className="note-input-area">
              <div className="note-input-combo">
                <input
                  type="text"
                  className="note-input"
                  placeholder="Add a case note..."
                  aria-label="New note"
                  disabled
                  style={{ opacity: 0.5, cursor: "default" }}
                />
                <button
                  className="note-send-btn"
                  disabled
                  aria-label="Send"
                >
                  <Send className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDeleteDialog
        open={confirmDeleteId !== null}
        what="note"
        deleting={deleting}
        onKeep={() => setConfirmDeleteId(null)}
        onDelete={() => {
          if (confirmDeleteId) void deleteNote(confirmDeleteId);
        }}
        onCloseAutoFocus={returnFocus}
      />
    </div>
  );
}

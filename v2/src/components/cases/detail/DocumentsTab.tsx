"use client";

import { DocumentsCollage } from "@/components/greenCard/PageCollages";
import { useState, useRef, useCallback, useEffect } from "react";
import { ArrowsOutIcon, CaretLeftIcon, CaretRightIcon, CircleNotchIcon, DownloadIcon, FileTextIcon, FileXlsIcon, FolderOpenIcon, ImageIcon as ImageIcon, TrashIcon as Trash2, UploadIcon, XIcon } from "@phosphor-icons/react";
import { validateDocumentFile } from "@/lib/documents/validation";
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  type DocumentCategory,
} from "@/lib/documents";
import { Button } from "@/components/ui/button";
import { ConfirmDeleteDialog } from "./ConfirmDeleteDialog";
import { fmtTimestamp } from "./case-detail-utils";
import type { CaseDetailData } from "./case-detail-types";
import { FIELD_BOX } from "@/lib/fieldBox";

type DocumentEntry = NonNullable<CaseDetailData["documents"]>[number];

interface DocumentsTabProps {
  documents: DocumentEntry[];
  /** Uploads one file; resolves to null when it's saved, or the reason it wasn't. */
  onUpload?: (file: File, category?: DocumentCategory) => Promise<string | null>;
  onDelete?: (documentId: string) => Promise<void>;
  /** Moves a saved file to another category. */
  onCategory?: (documentId: string, category: DocumentCategory) => Promise<void>;
  /** The petition's own form, which names its category (petitionFormOf: the I-360 for EB-4, the I-526 for EB-5). */
  petitionForm?: string;
}

const ITEMS_PER_PAGE = 10;

/** A select at the controls' height (44px), the input's own outline, 16px on a phone so iOS doesn't zoom in. */
const SELECT = `disabled:opacity-60 ${FIELD_BOX}`;

/** A file chosen and waiting to go up, with its category and, after a failed try, why. */
interface PendingFile {
  key: string;
  file: File;
  category: DocumentCategory;
  error?: string;
  /** Why the upload would refuse this file, known as soon as it's chosen. */
  refused?: string;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileTypeLabel(mimeType: string): string {
  if (mimeType.includes("pdf")) return "PDF";
  if (mimeType.includes("png")) return "PNG";
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "JPG";
  if (mimeType.includes("tiff") || mimeType.includes("tif")) return "TIFF";
  if (mimeType.includes("word") || mimeType.includes("docx")) return "DOCX";
  if (mimeType.includes("excel") || mimeType.includes("xlsx") || mimeType.includes("spreadsheet")) return "XLSX";
  if (mimeType.includes("csv")) return "CSV";
  if (mimeType.includes("text")) return "TXT";
  return "FILE";
}

function getFileIcon(mimeType: string) {
  if (mimeType.startsWith("image/")) return <ImageIcon className="h-5 w-5" />;
  if (mimeType.includes("spreadsheet") || mimeType.includes("excel") || mimeType.includes("xlsx"))
    return <FileXlsIcon className="h-5 w-5" />;
  return <FileTextIcon className="h-5 w-5" />;
}

const ACCEPT_STRING = ".pdf,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.tiff,.tif";

function canPreview(mimeType: string): boolean {
  return mimeType === "application/pdf" || mimeType.startsWith("image/");
}

function DocumentPreview({ doc, onFullscreen }: { doc: DocumentEntry; onFullscreen?: () => void }) {
  if (doc.mimeType === "application/pdf") {
    return (
      <div style={{ position: "relative" }}>
        <iframe
          data-private
          src={doc.url}
          title={doc.name}
          style={{
            width: "100%",
            height: 300,
            border: "1px solid var(--border)",
            background: "var(--background)",
          }}
        />
        {onFullscreen && (
          <button
            className="icon-btn"
            onClick={onFullscreen}
            title="Full screen"
            style={{ position: "absolute", top: 8, right: 8 }}
          >
            <ArrowsOutIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  if (doc.mimeType.startsWith("image/")) {
    return (
      <div
        style={{
          position: "relative",
          border: "1px solid var(--border)",
          background: "var(--muted)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          maxHeight: 300,
          overflow: "hidden",
          cursor: onFullscreen ? "pointer" : "default",
        }}
        onClick={onFullscreen}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          data-private
          src={doc.url}
          alt={doc.name}
          style={{
            maxWidth: "100%",
            maxHeight: 300,
            objectFit: "contain",
          }}
        />
        {onFullscreen && (
          <button
            className="icon-btn"
            title="Full screen"
            style={{ position: "absolute", top: 8, right: 8 }}
            onClick={(e) => { e.stopPropagation(); onFullscreen(); }}
          >
            <ArrowsOutIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  // Fallback for non-previewable files
  const typeLabel = getFileTypeLabel(doc.mimeType);
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        background: "var(--muted)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        height: 160,
      }}
    >
      <div style={{ textAlign: "center", color: "var(--muted-foreground)" }}>
        {getFileIcon(doc.mimeType)}
        <div
          style={{
            fontSize: "0.875rem",
            marginTop: 8,
          }}
        >
          {typeLabel}, {formatFileSize(doc.size)}
        </div>
        <div
          style={{
            fontSize: "0.875rem",
            marginTop: 4,
            opacity: 0.7,
          }}
        >
          Download to view
        </div>
      </div>
    </div>
  );
}

function FullscreenViewer({
  doc,
  onClose,
  onNav,
  hasPrev,
  hasNext,
  onDelete,
}: {
  doc: DocumentEntry;
  onClose: () => void;
  onNav: (dir: number) => void;
  hasPrev: boolean;
  hasNext: boolean;
  onDelete?: (id: string) => void;
}) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && hasPrev) onNav(-1);
      if (e.key === "ArrowRight" && hasNext) onNav(1);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose, onNav, hasPrev, hasNext]);

  return (
    <div className="doc-fullscreen-overlay" onClick={onClose}>
      <div className="doc-fullscreen-header" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button
            className="icon-btn"
            onClick={() => onNav(-1)}
            disabled={!hasPrev}
            title="Previous"
          >
            <CaretLeftIcon className="h-3.5 w-3.5" />
          </button>
          <button
            className="icon-btn"
            onClick={() => onNav(1)}
            disabled={!hasNext}
            title="Next"
          >
            <CaretRightIcon className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="doc-fullscreen-name" data-private>{doc.name}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
          <a
            href={doc.url}
            download={doc.name}
            target="_blank"
            rel="noopener noreferrer"
            className="icon-btn"
            style={{ width: "auto", padding: "4px 10px", gap: 6, display: "flex", alignItems: "center", textDecoration: "none" }}
          >
            <DownloadIcon className="h-3.5 w-3.5" /> Download
          </a>
          {onDelete && (
            <button
              className="icon-btn icon-btn-danger"
              style={{ width: "auto", padding: "4px 10px", gap: 6, display: "flex", alignItems: "center", color: "var(--destructive)" }}
              onClick={() => { onDelete(doc.id); onClose(); }}
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          )}
          <button className="icon-btn" onClick={onClose} title="Close (Esc)">
            <XIcon className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      <div className="doc-fullscreen-body" onClick={(e) => e.stopPropagation()}>
        {doc.mimeType === "application/pdf" ? (
          <iframe data-private src={doc.url} title={doc.name} style={{ width: "100%", height: "100%", border: "none", background: "#fff" }} />
        ) : doc.mimeType.startsWith("image/") ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img data-private src={doc.url} alt={doc.name} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
        ) : (
          <div style={{ textAlign: "center", color: "var(--muted-foreground)", padding: 40 }}>
            {getFileIcon(doc.mimeType)}
            <div style={{ marginTop: 12, fontSize: "0.875rem" }}>Preview not available. Download to view.</div>
          </div>
        )}
      </div>
    </div>
  );
}

export function DocumentsTab({
  documents,
  onUpload,
  onDelete,
  onCategory,
  petitionForm = "I-140",
}: DocumentsTabProps) {
  const categoryLabel = (c: DocumentCategory) => (c === "i140" ? petitionForm : DOCUMENT_CATEGORY_LABELS[c]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [pending, setPending] = useState<PendingFile[]>([]);
  const [isDragOver, setIsDragOver] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [fullscreenId, setFullscreenId] = useState<string | null>(null);
  const [page, setPage] = useState(0);
  const [filterCategory, setFilterCategory] = useState<DocumentCategory | "all">("all");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredDocs = filterCategory === "all"
    ? documents
    : documents.filter((d) => d.category === filterCategory);

  const selectedDoc = selectedId ? documents.find((d) => d.id === selectedId) || null : null;
  const fullscreenDoc = fullscreenId ? documents.find((d) => d.id === fullscreenId) || null : null;
  const isOpen = selectedDoc !== null;

  const totalPages = Math.ceil(filteredDocs.length / ITEMS_PER_PAGE);
  const pagedDocs = filteredDocs.slice(page * ITEMS_PER_PAGE, (page + 1) * ITEMS_PER_PAGE);


  // Below 768px the preview replaces the list, so the row that opened it is gone and focus falls to the page:
  // it goes to the preview's Close button, and closing hands it back to the row.
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (selectedId && document.activeElement === document.body) closeRef.current?.focus();
  }, [selectedId]);

  function closePreview() {
    const opened = selectedId;
    setSelectedId(null);
    setTimeout(() => document.querySelector<HTMLElement>(`[data-row="${opened}"]`)?.focus(), 0);
  }

  const selectedIdx = filteredDocs.findIndex((d) => d.id === selectedId);

  // The preview's arrows step through the list as it's shown, and the list turns to the page they land on.
  // Paging and filtering never move the selection, so they never fight it.
  function navDoc(dir: number) {
    if (selectedIdx < 0) return;
    const next = selectedIdx + dir;
    const target = filteredDocs[next];
    if (next < 0 || !target) return;
    setSelectedId(target.id);
    setPage(Math.floor(next / ITEMS_PER_PAGE));
  }

  function navFullscreen(dir: number) {
    const idx = documents.findIndex((d) => d.id === fullscreenId);
    if (idx < 0) return;
    const next = idx + dir;
    const target = documents[next];
    if (next >= 0 && target) setFullscreenId(target.id);
  }

  // Chosen or dropped files wait in a list (each with a category) until
  // "Upload" sends them, one at a time. A file that fails stays, with the
  // reason beside it, so it can be sent again without picking it again.
  const handleFileStage = useCallback(
    (files: FileList | File[] | null | undefined) => {
      if (!onUpload || !files) return;
      const added = Array.from(files).map((file, i) => ({
        key: `${Date.now()}-${i}-${file.name}`,
        file,
        category: "general" as DocumentCategory,
      }));
      if (!added.length) return;
      setPending((now) => [...now, ...added]);
      // The upload's own check, run as soon as a file is chosen, so a file it would refuse says why before Upload.
      for (const item of added) {
        void validateDocumentFile(item.file).then((v) => {
          if (!v.valid) setPending((now) => now.map((p) => (p.key === item.key ? { ...p, refused: v.error } : p)));
        });
      }
    },
    [onUpload]
  );

  const handleConfirmUpload = useCallback(async () => {
    if (!onUpload || pending.length === 0 || isUploading) return;
    setIsUploading(true);
    try {
      for (const item of pending) {
        const reason = await onUpload(item.file, item.category);
        setPending((now) =>
          reason === null ? now.filter((p) => p.key !== item.key) : now.map((p) => (p.key === item.key ? { ...p, error: reason } : p)),
        );
      }
    } finally {
      setIsUploading(false);
    }
  }, [onUpload, pending, isUploading]);

  const removePending = useCallback((key: string) => {
    setPending((now) => now.filter((p) => p.key !== key));
  }, []);

  const setPendingCategoryFor = useCallback((key: string, category: DocumentCategory) => {
    setPending((now) => now.map((p) => (p.key === key ? { ...p, category } : p)));
  }, []);

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      handleFileStage(e.target.files);
      e.target.value = "";
    },
    [handleFileStage]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      handleFileStage(e.dataTransfer.files);
    },
    [handleFileStage]
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  }, []);

  // The dialog stays open, saying "Deleting…", until the delete has finished (it had closed on the click).
  const [deleting, setDeleting] = useState(false);
  const handleConfirmDelete = useCallback(async () => {
    if (!onDelete || !confirmDeleteId) return;
    setDeleting(true);
    try {
      await onDelete(confirmDeleteId);
      setConfirmDeleteId(null);
      if (selectedId === confirmDeleteId) setSelectedId(null);
      if (fullscreenId === confirmDeleteId) setFullscreenId(null);
    } catch {
      // Parent handler (handleDeleteDocument) already calls handleOperationError
      setConfirmDeleteId(null);
    } finally {
      setDeleting(false);
    }
  }, [onDelete, confirmDeleteId, selectedId, fullscreenId]);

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

  const fullscreenIdx = fullscreenDoc ? documents.findIndex((d) => d.id === fullscreenDoc.id) : -1;

  return (
    <div className="space-y-6">
      <div>
        <div className="detail-card" style={{ overflow: "hidden" }}>
          <div className="detail-card-head" style={{ gap: 8 }}>
            <h2 className="flex items-center gap-1.5">
              <FolderOpenIcon className="h-3.5 w-3.5" />
              Documents
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="documents-filter">Show</label>
              <select
                ref={filterRef}
                id="documents-filter"
                value={filterCategory}
                onChange={(e) => { setFilterCategory(e.target.value as DocumentCategory | "all"); setPage(0); }}
                className={SELECT}
              >
                <option value="all">All ({documents.length})</option>
                {DOCUMENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{categoryLabel(c)}</option>
                ))}
              </select>{" "}
              {onUpload && (
                <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()} disabled={isUploading}>
                  <UploadIcon className="size-4" aria-hidden="true" />
                  Add files
                </Button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ACCEPT_STRING}
                onChange={handleInputChange}
                className="hidden"
              />
            </div>
          </div>

          {/* Files waiting to go up: outside the split view, so a phone sees them with the preview open. */}
          {pending.length > 0 && (
            <div className="space-y-2 border-b-2 border-border bg-muted p-3">
              <ul className="space-y-2">
                {pending.map((p) => (
                  <li key={p.key} className="flex flex-wrap items-center gap-2">
                    <FileTextIcon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate font-mono text-sm font-semibold" title={p.file.name} data-private>
                      {p.file.name}
                    </span>{" "}
                    <label className="sr-only" htmlFor={`cat-${p.key}`}>Category for {p.file.name}</label>
                    <select
                      id={`cat-${p.key}`}
                      value={p.category}
                      onChange={(e) => setPendingCategoryFor(p.key, e.target.value as DocumentCategory)}
                      className={SELECT}
                      disabled={isUploading}
                    >
                      {DOCUMENT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {categoryLabel(c)}
                        </option>
                      ))}
                    </select>{" "}
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removePending(p.key)}
                      disabled={isUploading}
                      aria-label={`Remove ${p.file.name}`}
                    >
                      <XIcon className="size-4" aria-hidden="true" />
                    </Button>
                    {p.refused || p.error ? (
                      <p role="alert" className="basis-full text-sm font-semibold text-destructive">
                        {p.refused ?? p.error}
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>{" "}
              <Button type="button" onClick={handleConfirmUpload} disabled={isUploading || pending.some((p) => p.refused)}>
                {isUploading ? <CircleNotchIcon className="size-4 animate-spin" aria-hidden="true" /> : <UploadIcon className="size-4" aria-hidden="true" />}
                {isUploading ? "Uploading" : pending.length === 1 ? "Upload 1 file" : `Upload ${pending.length} files`}
              </Button>
            </div>
          )}

          <div className={`split-wrap${isOpen ? " preview-open" : ""}`}>
            <div className="split-list">
              {pagedDocs.length > 0 ? (
                <div className="scroll-list">
                  {pagedDocs.map((doc) => {
                    const typeLabel = getFileTypeLabel(doc.mimeType);
                    const catLabel = doc.category
                      ? categoryLabel(doc.category)
                      : null;
                    return (
                      // The name is the row's one button, stretched over the row, so a keyboard opens it too.
                      <div key={doc.id} className={`doc-row relative${doc.id === selectedId ? " selected" : ""}`}>
                        <div className="doc-icon">{typeLabel}</div>
                        <div className="doc-info">
                          <div className="doc-name" title={doc.name} data-private>
                            <button
                              type="button"
                              data-row={doc.id}
                              onClick={() => setSelectedId(doc.id)}
                              aria-current={doc.id === selectedId ? "true" : undefined}
                              className="min-w-0 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
                            >
                              {doc.name}
                            </button>
                          </div>
                          <div className="doc-meta">
                            {typeLabel}
                            {catLabel && <>, {catLabel}</>}
                            , {formatFileSize(doc.size)},{" "}
                            {fmtTimestamp(doc.uploadedAt)}
                          </div>
                        </div>
                        <div className="flex-row doc-actions relative z-10" style={{ gap: 4, flexShrink: 0 }}>
                          <a
                            href={doc.url}
                            download={doc.name}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="icon-btn"
                            title="Download"
                            aria-label={`Download ${doc.name}`}
                            style={{ display: "flex", alignItems: "center", justifyContent: "center" }}
                          >
                            <DownloadIcon className="h-3.5 w-3.5" />
                          </a>
                          {onDelete && (
                            <button
                              className="icon-btn icon-btn-danger"
                              title="Delete"
                              aria-label={`Delete ${doc.name}`}
                              style={{ color: "var(--destructive)" }}
                              onClick={(e) => askDelete(doc.id, e.currentTarget)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : documents.length === 0 ? (
                <div
                  className="detail-empty-state text-center"
                  style={{ padding: "32px 20px" }}
                >
                  <DocumentsCollage className="mx-auto mb-4 max-w-md text-left" />
                  <div className="detail-empty-state-title">No documents</div>
                  <div className="detail-empty-state-desc">
                    {onUpload
                      ? "Upload documents using the button above or drag files below."
                      : "No documents have been added to this case."}
                  </div>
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

              {/* Drag & drop area: more files can be added while some wait. */}
              {onUpload && (
                <div className="p-4">
                  <button
                    type="button"
                    className={`flex min-h-12 w-full items-center justify-center gap-2 border-2 border-dashed px-4 py-3 font-heading text-sm font-bold transition-colors ${
                      isDragOver ? "border-primary-text bg-tint text-foreground" : "border-input text-soft hover:border-foreground hover:text-foreground"
                    }`}
                    onClick={() => fileInputRef.current?.click()}
                    onDrop={handleDrop}
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    disabled={isUploading}
                  >
                    <UploadIcon className="size-4" aria-hidden="true" />
                    {isDragOver ? "Drop to add them" : "Drag files here, or click to choose"}
                  </button>
                </div>
              )}
            </div>
            <div className="split-preview">
              {selectedDoc && (
                <div className="split-preview-inner">
                  {/* Nav */}
                  <div className="preview-nav">
                    <div className="preview-nav-btns">
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => navDoc(-1)}
                        disabled={selectedIdx <= 0}
                        title="Previous"
                        aria-label="Previous document"
                      >
                        <CaretLeftIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => navDoc(1)}
                        disabled={selectedIdx < 0 || selectedIdx >= filteredDocs.length - 1}
                        title="Next"
                        aria-label="Next document"
                      >
                        <CaretRightIcon className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <button
                      type="button"
                      ref={closeRef}
                      className="icon-btn"
                      onClick={closePreview}
                      title="Close"
                      aria-label="Close the preview"
                    >
                      <XIcon className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {/* File preview */}
                  <div style={{ marginBottom: 20 }}>
                    <DocumentPreview
                      doc={selectedDoc}
                      onFullscreen={canPreview(selectedDoc.mimeType) ? () => setFullscreenId(selectedDoc.id) : undefined}
                    />
                  </div>

                  {/* Title */}
                  <div className="preview-title" title={selectedDoc.name} data-private>
                    {selectedDoc.name}
                  </div>

                  {/* Meta */}
                  <div className="preview-meta">
                    <span>Uploaded: {fmtTimestamp(selectedDoc.uploadedAt)}</span>{" "}
                    <span>{getFileTypeLabel(selectedDoc.mimeType)}</span>{" "}
                    <span>{formatFileSize(selectedDoc.size)}</span>
                    {onCategory ? (
                      <span>
                        <label className="sr-only" htmlFor="document-category">Category for {selectedDoc.name}</label>
                        <select
                          id="document-category"
                          value={selectedDoc.category ?? "general"}
                          onChange={(e) => void onCategory(selectedDoc.id, e.target.value as DocumentCategory)}
                          className={SELECT}
                        >
                          {DOCUMENT_CATEGORIES.map((c) => (
                            <option key={c} value={c}>{categoryLabel(c)}</option>
                          ))}
                        </select>
                      </span>
                    ) : selectedDoc.category ? (
                      <span
                        style={{
                          fontWeight: 700,
                          fontSize: "0.875rem",
                          padding: "2px 6px",
                          border: "1px solid var(--border)",
                          background: "var(--muted)",
                        }}
                      >
                        {categoryLabel(selectedDoc.category as DocumentCategory) || selectedDoc.category}
                      </span>
                    ) : null}
                  </div>

                  {/* Actions */}
                  <div style={{ display: "flex", gap: 8, marginTop: 24, flexWrap: "wrap" }}>
                    {canPreview(selectedDoc.mimeType) && (
                      <button
                        className="icon-btn"
                        style={{
                          width: "auto",
                          padding: "4px 12px",
                          gap: 6,
                          display: "flex",
                          alignItems: "center",
                        }}
                        onClick={() => setFullscreenId(selectedDoc.id)}
                      >
                        <ArrowsOutIcon className="h-3.5 w-3.5" /> Full screen
                      </button>
                    )}
                    <a
                      href={selectedDoc.url}
                      download={selectedDoc.name}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="icon-btn"
                      style={{
                        width: "auto",
                        padding: "4px 12px",
                        gap: 6,
                        display: "flex",
                        alignItems: "center",
                        textDecoration: "none",
                      }}
                    >
                      <DownloadIcon className="h-3.5 w-3.5" /> Download
                    </a>
                    {onDelete && (
                      <button
                        className="icon-btn icon-btn-danger"
                        style={{
                          width: "auto",
                          padding: "4px 12px",
                          gap: 6,
                          display: "flex",
                          alignItems: "center",
                          color: "var(--destructive)",
                        }}
                        onClick={(e) => askDelete(selectedDoc.id, e.currentTarget)}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDeleteDialog
        open={confirmDeleteId !== null}
        what="document"
        deleting={deleting}
        onKeep={() => setConfirmDeleteId(null)}
        onDelete={() => void handleConfirmDelete()}
        onCloseAutoFocus={returnFocus}
      />

      {/* Fullscreen viewer */}
      {fullscreenDoc && (
        <FullscreenViewer
          doc={fullscreenDoc}
          onClose={() => setFullscreenId(null)}
          onNav={navFullscreen}
          hasPrev={fullscreenIdx > 0}
          hasNext={fullscreenIdx < documents.length - 1}
          onDelete={onDelete ? (id) => askDelete(id) : undefined}
        />
      )}
    </div>
  );
}

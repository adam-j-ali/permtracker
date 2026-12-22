import { httpAction, internalAction, internalMutation, internalQuery, mutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v, ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getCurrentUserId, getCurrentUserIdOrNull, verifyOwnership } from "./lib/auth";
import { recordError } from "./lib/errorRecording";
import { newEntryId } from "./lib/ids";
import { recruitmentStep } from "./lib/perm/recruitment/steps";
import { rateLimiter } from "./rateLimitConfig";
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  ALLOWED_DOCUMENT_CONTENT_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
  MAX_DOCUMENTS_PER_CASE,
  MAX_DOCUMENT_NAME_LENGTH,
  DOCUMENT_CAP_MESSAGE,
  UPLOAD_CLAIM_WINDOW_MS,
  UPLOAD_GONE_MESSAGE,
} from "./lib/documents";

const documentCategory = v.union(
  v.literal("pwd"),
  v.literal("recruitment"),
  v.literal("eta9089"),
  v.literal("i140"),
  v.literal("general"),
);

/**
 * Step 1 of 2: Generate a short-lived upload URL for direct browser-to-storage upload.
 * Validates file metadata (extension, content type, size) before returning URL.
 * Client uploads to the returned URL, then calls saveDocument (step 2) with the storageId.
 */
export const generateUploadUrl = mutation({
  args: {
    caseId: v.id("cases"),
    fileName: v.string(),
    contentType: v.string(),
    fileSize: v.number(),
  },
  handler: async (ctx, args) => {
    const userId = await getCurrentUserId(ctx);
    const caseDoc = await ctx.db.get(args.caseId);
    await verifyOwnership(ctx, caseDoc, "case");
    if (!caseDoc) throw new ConvexError("Case not found");
    await rateLimiter.limit(ctx, "documentUpload", { key: userId, throws: true });
    await rateLimiter.limit(ctx, "documentUploadDaily", { key: userId, throws: true });

    // Validate extension
    const ext = args.fileName.split(".").pop()?.toLowerCase();
    if (!ext || !ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
      throw new ConvexError(`File type .${ext || "unknown"} is not allowed`);
    }

    // Validate content type
    if (!ALLOWED_DOCUMENT_CONTENT_TYPES.has(args.contentType)) {
      throw new ConvexError(
        `Content type ${args.contentType} is not allowed`
      );
    }

    // Validate size
    if (args.fileSize > MAX_DOCUMENT_SIZE_BYTES) {
      throw new ConvexError("That file is over 20 MB, the most one document holds.");
    }

    // Check document count
    const existingDocs = caseDoc.documents || [];
    if (existingDocs.length >= MAX_DOCUMENTS_PER_CASE) {
      throw new ConvexError(
        DOCUMENT_CAP_MESSAGE
      );
    }

    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Step 2 of 2: Save document metadata after successful upload.
 * Re-validates extension, content type, size, and document count server-side.
 * Truncates the file name and adds the document to the case. The file opens at the site's signed-in address
 * (caseFilePath), never at a storage address.
 */
export const saveDocument = mutation({
  args: {
    caseId: v.id("cases"),
    storageId: v.string(),
    fileName: v.string(),
    contentType: v.string(),
    fileSize: v.number(),
    category: v.optional(documentCategory),
    /** The recruitment step the file proves (convex/lib/perm/recruitment/steps.ts), when it's uploaded into a slot. */
    step: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await getCurrentUserId(ctx);
    const caseDoc = await ctx.db.get(args.caseId);
    await verifyOwnership(ctx, caseDoc, "case");
    if (!caseDoc) throw new ConvexError("Case not found");
    if (args.step !== undefined && !recruitmentStep(args.step)) throw new ConvexError("That isn't a recruitment step.");

    // Re-validate extension (defense-in-depth — client may skip step 1)
    const ext = args.fileName.split(".").pop()?.toLowerCase();
    if (!ext || !ALLOWED_DOCUMENT_EXTENSIONS.has(ext)) {
      throw new ConvexError(`File type .${ext || "unknown"} is not allowed`);
    }

    // Re-validate content type
    if (!ALLOWED_DOCUMENT_CONTENT_TYPES.has(args.contentType)) {
      throw new ConvexError(`Content type ${args.contentType} is not allowed`);
    }

    // The file must be an upload from the last hour (UPLOAD_CLAIM_WINDOW_MS), read from storage's own record: an
    // older id names someone's saved document, and the id is all this mutation is given. Its size is the size
    // storage measured; the size the browser sent is checked above only so a refusal comes before the upload.
    const fileId = ctx.db.system.normalizeId("_storage", args.storageId);
    const file = fileId ? await ctx.db.system.get(fileId) : null;
    if (!fileId || !file || Date.now() - file._creationTime > UPLOAD_CLAIM_WINDOW_MS) {
      throw new ConvexError(UPLOAD_GONE_MESSAGE);
    }
    if (args.fileSize > MAX_DOCUMENT_SIZE_BYTES || file.size > MAX_DOCUMENT_SIZE_BYTES) {
      throw new ConvexError("That file is over 20 MB, the most one document holds.");
    }

    const existing = caseDoc.documents || [];
    if (existing.length >= MAX_DOCUMENTS_PER_CASE) {
      throw new ConvexError(DOCUMENT_CAP_MESSAGE);
    }

    const docEntry = {
      id: newEntryId("doc"),
      name: args.fileName.slice(0, MAX_DOCUMENT_NAME_LENGTH),
      storageId: fileId,
      mimeType: args.contentType,
      size: file.size,
      uploadedAt: Date.now(),
      // A file uploaded into a step's slot is a recruitment document.
      category: args.step ? ("recruitment" as const) : args.category,
      ...(args.step ? { step: args.step } : {}),
    };

    await ctx.db.patch(args.caseId, {
      documents: [...existing, docEntry],
    });

    return docEntry.id;
  },
});

/**
 * Say which recruitment step a saved document proves, or that it proves none (`step` null). The file and its other
 * details stay as they are.
 */
export const setDocumentStep = mutation({
  args: {
    caseId: v.id("cases"),
    documentId: v.string(),
    step: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getCurrentUserId(ctx);
    const caseDoc = await ctx.db.get(args.caseId);
    await verifyOwnership(ctx, caseDoc, "case");
    if (!caseDoc) throw new ConvexError("Case not found");
    if (args.step !== null && !recruitmentStep(args.step)) throw new ConvexError("That isn't a recruitment step.");
    const docs = caseDoc.documents || [];
    if (!docs.some((d) => d.id === args.documentId)) throw new ConvexError("That document isn't on this case.");
    await ctx.db.patch(args.caseId, {
      documents: docs.map((d) => {
        if (d.id !== args.documentId) return d;
        const { step: _old, ...rest } = d;
        void _old;
        return args.step === null ? rest : { ...rest, step: args.step, category: "recruitment" as const };
      }),
    });
    return null;
  },
});

/** Move a saved document to another category. One moved out of recruitment stops proving the step it was filed under. */
export const setDocumentCategory = mutation({
  args: { caseId: v.id("cases"), documentId: v.string(), category: documentCategory },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getCurrentUserId(ctx);
    const caseDoc = await ctx.db.get(args.caseId);
    await verifyOwnership(ctx, caseDoc, "case");
    if (!caseDoc) throw new ConvexError("Case not found");
    const docs = caseDoc.documents || [];
    if (!docs.some((d) => d.id === args.documentId)) throw new ConvexError("That document isn't on this case.");
    await ctx.db.patch(args.caseId, {
      documents: docs.map((d) => {
        if (d.id !== args.documentId) return d;
        const { step, ...rest } = d;
        return { ...rest, category: args.category, ...(step && args.category === "recruitment" ? { step } : {}) };
      }),
    });
    return null;
  },
});

/**
 * Remove a document from a case and delete it from storage.
 */
export const removeDocument = mutation({
  args: {
    caseId: v.id("cases"),
    documentId: v.string(),
  },
  handler: async (ctx, args) => {
    await getCurrentUserId(ctx);
    const caseDoc = await ctx.db.get(args.caseId);
    await verifyOwnership(ctx, caseDoc, "case");
    if (!caseDoc) throw new ConvexError("Case not found");

    const docs = caseDoc.documents || [];
    const doc = docs.find((d) => d.id === args.documentId);
    if (!doc) {
      throw new ConvexError("Document not found");
    }

    // Delete from Convex file storage
    if (doc.storageId) {
      try {
        await ctx.storage.delete(doc.storageId as Id<"_storage">);
      } catch (error) {
        await recordError(ctx, "mutation", "documents.removeDocument", error, {
          resourceId: doc.storageId,
        });
      }
    }

    // Remove from array
    await ctx.db.patch(args.caseId, {
      documents: docs.filter((d) => d.id !== args.documentId),
    });
  },
});

// ============================================================================
// Opening a file
// ============================================================================

/** One file of the signed-in person's own live case, or null: another account's, a deleted case's, or none. */
export const ownFile = internalQuery({
  args: { caseId: v.string(), documentId: v.string() },
  returns: v.union(v.null(), v.object({ storageId: v.id("_storage"), name: v.string(), mimeType: v.string() })),
  handler: async (ctx, args) => {
    const userId = await getCurrentUserIdOrNull(ctx);
    const caseId = ctx.db.normalizeId("cases", args.caseId);
    if (userId === null || caseId === null) return null;
    const caseDoc = await ctx.db.get(caseId);
    if (!caseDoc || caseDoc.userId !== userId || caseDoc.deletedAt !== undefined) return null;
    const doc = (caseDoc.documents ?? []).find((d) => d.id === args.documentId);
    const storageId = doc?.storageId ? ctx.db.system.normalizeId("_storage", doc.storageId) : null;
    return doc && storageId ? { storageId, name: doc.name, mimeType: doc.mimeType } : null;
  },
});

/**
 * GET /case-file?case=<id>&document=<id>, with the person's own session as the bearer token: the file's bytes, for the
 * site's /api/case-documents to pass on. Every miss answers the same 404, so nobody learns that a case exists.
 */
export const serveCaseFile = httpAction(async (ctx, request) => {
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!(await ctx.auth.getUserIdentity())) return new Response("Sign in to open this file.", { status: 401, headers });
  const params = new URL(request.url).searchParams;
  const file = await ctx.runQuery(internal.documents.ownFile, {
    caseId: params.get("case") ?? "",
    documentId: params.get("document") ?? "",
  });
  const blob = file ? await ctx.storage.get(file.storageId) : null;
  if (!file || !blob) return new Response("That file isn't on your cases.", { status: 404, headers });
  // The type the case holds was checked at upload; the one storage kept is whatever the uploader's request said.
  const type = ALLOWED_DOCUMENT_CONTENT_TYPES.has(file.mimeType) ? file.mimeType : "application/octet-stream";
  const shown = type === "application/pdf" || type.startsWith("image/");
  return new Response(blob, {
    status: 200,
    headers: {
      ...headers,
      "Content-Type": type,
      "Content-Disposition": `${shown ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(file.name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
    },
  });
});

// ============================================================================
// Closing the addresses handed out before (run by hand, once)
// ============================================================================

/** The files whose case still holds a storage address, up to `limit`. */
export const filesWithOldAddresses = internalQuery({
  args: { limit: v.number() },
  returns: v.array(v.object({ caseId: v.id("cases"), documentId: v.string(), storageId: v.string() })),
  handler: async (ctx, args) => {
    const out: { caseId: Id<"cases">; documentId: string; storageId: string }[] = [];
    for await (const c of ctx.db.query("cases")) {
      for (const d of c.documents ?? []) {
        if (d.url && d.storageId && out.length < args.limit) out.push({ caseId: c._id, documentId: d.id, storageId: d.storageId });
      }
      if (out.length >= args.limit) break;
    }
    return out;
  },
});

/** Point one document at its new copy and drop its old address. False when the document changed or went meanwhile. */
export const swapFile = internalMutation({
  args: { caseId: v.id("cases"), documentId: v.string(), from: v.string(), to: v.id("_storage") },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const c = await ctx.db.get(args.caseId);
    if (!c?.documents?.some((d) => d.id === args.documentId && d.storageId === args.from)) return false;
    await ctx.db.patch(args.caseId, {
      documents: c.documents.map((d) => {
        if (d.id !== args.documentId) return d;
        const { url: _old, ...rest } = d;
        void _old;
        return { ...rest, storageId: args.to };
      }),
    });
    return true;
  },
});

/**
 * Moves each file that has a storage address on its case to a new copy and deletes the first, which is the only way an
 * address already handed out stops opening. `dryRun` only counts. The old copy goes after the case points at the new.
 */
export const renewCaseFiles = internalAction({
  args: { dryRun: v.boolean(), limit: v.optional(v.number()) },
  returns: v.object({ found: v.number(), moved: v.number(), unreadable: v.number() }),
  handler: async (ctx, args): Promise<{ found: number; moved: number; unreadable: number }> => {
    const files: { caseId: Id<"cases">; documentId: string; storageId: string }[] = await ctx.runQuery(
      internal.documents.filesWithOldAddresses, { limit: args.limit ?? 50 });
    let moved = 0;
    let unreadable = 0;
    if (!args.dryRun) {
      for (const f of files) {
        const from = f.storageId as Id<"_storage">;
        const blob = await ctx.storage.get(from);
        if (!blob) {
          unreadable++;
          continue;
        }
        const to = await ctx.storage.store(blob);
        const swapped: boolean = await ctx.runMutation(internal.documents.swapFile, {
          caseId: f.caseId, documentId: f.documentId, from: f.storageId, to });
        await ctx.storage.delete(swapped ? from : to);
        if (swapped) moved++;
      }
    }
    return { found: files.length, moved, unreadable };
  },
});

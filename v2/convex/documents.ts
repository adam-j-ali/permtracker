import { mutation } from "./_generated/server";
import { v, ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { getCurrentUserId, verifyOwnership } from "./lib/auth";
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
 * Truncates the file name, retrieves the serving URL, and adds the document to the case.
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

    const url = await ctx.storage.getUrl(fileId);
    if (!url) {
      throw new ConvexError(UPLOAD_GONE_MESSAGE);
    }

    const existing = caseDoc.documents || [];
    if (existing.length >= MAX_DOCUMENTS_PER_CASE) {
      throw new ConvexError(DOCUMENT_CAP_MESSAGE);
    }

    const docEntry = {
      id: newEntryId("doc"),
      name: args.fileName.slice(0, MAX_DOCUMENT_NAME_LENGTH),
      url,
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

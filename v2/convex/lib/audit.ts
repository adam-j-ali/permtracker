/**
 * Audit Logging Library
 *
 * This module provides helpers for comprehensive audit logging of database changes:
 * - Field-level change tracking
 * - User action logging (create/update/delete)
 * - Metadata capture (IP, user agent, source)
 * - PII redaction for sensitive fields
 *
 * All audit logs are append-only and stored in the auditLogs table.
 */

import { MutationCtx } from "../_generated/server";
import type { Id, TableNames } from "../_generated/dataModel";
import { getCurrentUserId } from "./auth";
import { loggers } from "./logging";
import { recordError } from "./errorRecording";

const log = loggers.audit;

/**
 * Fields that should be redacted in audit logs to protect sensitive data
 * These fields will show [REDACTED] instead of actual values
 */
const SENSITIVE_FIELDS = new Set([
  // OAuth tokens
  "googleAccessToken",
  "googleRefreshToken",
  "token",
  // Authentication secrets
  "password",
  "passwordHash",
  "secret",
  "apiKey",
  // PII that shouldn't be logged
  "employerFein", // Employer tax ID (like SSN)
  "ssn",
  "socialSecurityNumber",
  // Session tokens
  "sessionToken",
  "refreshToken",
  "accessToken",
  // A browser's push address and its keys: the log would outlive one that was turned off
  "pushSubscription",
]);

/**
 * What a person wrote in these tables never goes into the change log: a change to one of these fields is logged by the
 * field's name alone. The log is kept while the account is open, so words in it would outlive the row they came from.
 */
const NAMED_ONLY: Readonly<Record<string, readonly string[]>> = {
  jobDescriptionTemplates: ["name", "description"],
};

/**
 * Helper to serialize values for comparison, handling BigInt
 * Redacts sensitive fields to prevent PII exposure in logs
 */
function serializeValue(value: unknown, field?: string): string {
  // Redact sensitive fields
  if (field && SENSITIVE_FIELDS.has(field)) {
    if (value === null || value === undefined) {
      return "[EMPTY]";
    }
    return "[REDACTED]";
  }

  return JSON.stringify(value, (key, v) => {
    // A file's storage address opens for anyone who holds it, so the change log never keeps one.
    if (field === "documents" && key === "url") return undefined;
    return typeof v === "bigint" ? v.toString() : v;
  });
}

/**
 * Audit action types
 */
export type AuditAction = "create" | "update" | "delete";

/**
 * Field-level change descriptor
 * Values are serialized to strings for consistent schema typing
 */
export type FieldChange = {
  field: string;
  oldValue?: string;
  newValue?: string;
};

/**
 * Optional audit metadata
 */
export type AuditMetadata = {
  ipAddress?: string;
  userAgent?: string;
  source?: "web" | "api" | "chatbot";
};

/**
 * Calculate field-level changes between two documents
 *
 * @param oldDoc - Previous document state (null for create)
 * @param newDoc - New document state (null for delete)
 * @returns Array of field changes
 */
export function calculateChanges(
  oldDoc: Record<string, unknown> | null,
  newDoc: Record<string, unknown> | null
): FieldChange[] {
  const changes: FieldChange[] = [];

  // Create: all new fields
  if (!oldDoc && newDoc) {
    for (const [field, value] of Object.entries(newDoc)) {
      // Skip internal Convex fields
      if (field.startsWith("_")) {
        continue;
      }
      changes.push({
        field,
        newValue: serializeValue(value, field),
      });
    }
    return changes;
  }

  // Delete: all old fields
  if (oldDoc && !newDoc) {
    for (const [field, value] of Object.entries(oldDoc)) {
      // Skip internal Convex fields
      if (field.startsWith("_")) {
        continue;
      }
      changes.push({
        field,
        oldValue: serializeValue(value, field),
      });
    }
    return changes;
  }

  // Update: only changed fields
  if (oldDoc && newDoc) {
    // Check all fields in new document
    for (const [field, newValue] of Object.entries(newDoc)) {
      // Skip internal Convex fields
      if (field.startsWith("_")) {
        continue;
      }

      const oldValue = oldDoc[field];
      const oldSerialized = serializeValue(oldValue, field);
      const newSerialized = serializeValue(newValue, field);

      // A redacted field is compared before it's redacted, so one secret swapped for another is logged as a change too.
      const swapped = SENSITIVE_FIELDS.has(field) && serializeValue(oldValue) !== serializeValue(newValue);
      if (oldSerialized !== newSerialized || swapped) {
        changes.push({
          field,
          oldValue: oldSerialized,
          newValue: newSerialized,
        });
      }
    }

    // Check for deleted fields (exist in old but not in new)
    for (const field of Object.keys(oldDoc)) {
      // Skip internal Convex fields
      if (field.startsWith("_")) {
        continue;
      }

      if (!(field in newDoc)) {
        changes.push({
          field,
          oldValue: serializeValue(oldDoc[field], field),
        });
      }
    }
  }

  return changes;
}

/**
 * Core audit logging function
 *
 * @param ctx - Mutation context
 * @param params - Audit log parameters
 */
export async function logAudit(
  ctx: MutationCtx,
  params: {
    tableName: string;
    documentId: Id<TableNames>;
    action: AuditAction;
    oldDoc?: Record<string, unknown> | null;
    newDoc?: Record<string, unknown> | null;
    metadata?: AuditMetadata;
    /** Override userId for internal mutations where getCurrentUserId() is unavailable */
    userId?: Id<"users">;
  }
): Promise<void> {
  try {
    const actorId = params.userId ?? await getCurrentUserId(ctx);
    // A case's changes are kept under the account it belongs to, whose restore, export and deletion read them there. A
    // colleague's (convex/team.ts) also says who made it.
    const holder = params.tableName === "cases" ? ((params.oldDoc ?? params.newDoc)?.userId as Id<"users"> | undefined) : undefined;
    const userId = holder ?? actorId;
    const namedOnly = NAMED_ONLY[params.tableName] ?? [];
    const changes = calculateChanges(params.oldDoc ?? null, params.newDoc ?? null).map((c) =>
      namedOnly.includes(c.field) ? { field: c.field } : c,
    );

    await ctx.db.insert("auditLogs", {
      userId,
      ...(actorId !== userId ? { actorId } : {}),
      tableName: params.tableName,
      documentId: params.documentId.toString(),
      action: params.action,
      changes: changes.length > 0 ? changes : undefined,
      metadata: params.metadata,
      timestamp: Date.now(),
    });
  } catch (error) {
    // Log the error but don't fail the main operation
    log.error('Failed to record audit entry', {
      error: error instanceof Error ? error.message : String(error),
      action: params.action,
      tableName: params.tableName,
      resourceId: params.documentId.toString(),
    });
    await recordError(ctx, "mutation", "audit.logAudit", error, {
      resourceId: params.documentId.toString(),
      extra: JSON.stringify({ action: params.action, tableName: params.tableName }),
    });
    // Don't re-throw - audit failure shouldn't break the main operation
  }
}

/**
 * Log a document creation
 *
 * @param ctx - Mutation context
 * @param tableName - Name of the table
 * @param documentId - ID of created document
 * @param newDoc - Created document data
 * @param metadata - Optional audit metadata
 */
export async function logCreate(
  ctx: MutationCtx,
  tableName: string,
  documentId: Id<TableNames>,
  newDoc: Record<string, unknown>,
  metadata?: AuditMetadata,
  userId?: Id<"users">
): Promise<void> {
  await logAudit(ctx, {
    tableName,
    documentId,
    action: "create",
    newDoc,
    metadata,
    userId,
  });
}

/**
 * Log a document update
 */
export async function logUpdate(
  ctx: MutationCtx,
  tableName: string,
  documentId: Id<TableNames>,
  oldDoc: Record<string, unknown>,
  newDoc: Record<string, unknown>,
  metadata?: AuditMetadata,
  userId?: Id<"users">
): Promise<void> {
  await logAudit(ctx, {
    tableName,
    documentId,
    action: "update",
    oldDoc,
    newDoc,
    metadata,
    userId,
  });
}

/**
 * Log a document deletion
 */
export async function logDelete(
  ctx: MutationCtx,
  tableName: string,
  documentId: Id<TableNames>,
  oldDoc: Record<string, unknown>,
  metadata?: AuditMetadata,
  userId?: Id<"users">
): Promise<void> {
  await logAudit(ctx, {
    tableName,
    documentId,
    action: "delete",
    oldDoc,
    metadata,
    userId,
  });
}

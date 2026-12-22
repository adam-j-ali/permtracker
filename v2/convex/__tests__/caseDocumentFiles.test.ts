/**
 * A case document's file is the uploader's own fresh upload (Nov 19 2026 security review). saveDocument took any
 * storage id, handed back its download address and let removeDocument delete the file, and it trusted the size the
 * browser sent. cases.create and cases.update stored a caller's document list as given, and deleting a case deletes
 * every file its list names. Each test below fails on the code before that review.
 */
import { describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { calculateChanges } from "../lib/audit";
import type { Id } from "../_generated/dataModel";
import {
  createAuthenticatedContext,
  createTestContext,
  finishScheduledFunctions,
  setupSchedulerTests,
} from "../../test-utils/convex";

type T = ReturnType<typeof createTestContext>;
type Who = Awaited<ReturnType<typeof createAuthenticatedContext>>;

async function seed() {
  const t = createTestContext();
  const owner = await createAuthenticatedContext(t, "Owner");
  const caseId = await owner.mutation(api.cases.create, {
    employerName: "Acme",
    positionTitle: "Engineer",
    pwdFilingDate: "2026-01-05",
    pwdDeterminationDate: "2026-02-10",
  });
  await finishScheduledFunctions(t);
  return { t, owner, caseId };
}

const pdf = (bytes: number) => new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
const upload = (t: T, bytes = 10): Promise<Id<"_storage">> => t.run((ctx) => ctx.storage.store(pdf(bytes)));
const save = (who: Who, caseId: Id<"cases">, storageId: string, fileSize = 10) =>
  who.mutation(api.documents.saveDocument, {
    caseId,
    storageId,
    fileName: "letter.pdf",
    contentType: "application/pdf",
    fileSize,
  });
const caseDocs = (t: T, caseId: Id<"cases">) => t.run(async (ctx) => (await ctx.db.get(caseId))?.documents ?? []);

setupSchedulerTests();

describe("saving a document", () => {
  it("attaches a fresh upload and records the size storage measured, never the size the browser sent", async () => {
    const { t, owner, caseId } = await seed();
    const file = await upload(t, 10);
    await save(owner, caseId, file, 5);
    const docs = await caseDocs(t, caseId);
    expect(docs).toHaveLength(1);
    expect(docs[0]?.size).toBe(10);
    expect(docs[0]?.storageId).toBe(file);
  });

  it("refuses a file uploaded more than an hour ago, so nobody can claim an old upload by its id", async () => {
    vi.setSystemTime(new Date("2026-11-19T12:00:00Z"));
    const { t, owner, caseId } = await seed();
    const old = await upload(t);
    vi.setSystemTime(new Date("2026-11-19T13:01:00Z"));
    await expect(save(owner, caseId, old)).rejects.toThrow();
    expect(await caseDocs(t, caseId)).toHaveLength(0);
  });

  it("refuses an id that names no upload", async () => {
    const { t, owner, caseId } = await seed();
    await expect(save(owner, caseId, "kg2bq7x0000000000000000000000000")).rejects.toThrow();
    expect(await caseDocs(t, caseId)).toHaveLength(0);
  });
});

describe("changing a saved document's category", () => {
  it("moves it, drops the recruitment step it proved when it leaves recruitment, and is the owner's alone", async () => {
    const { t, owner, caseId } = await seed();
    await save(owner, caseId, await upload(t));
    const id = (await caseDocs(t, caseId))[0]!.id;
    await owner.mutation(api.documents.setDocumentStep, { caseId, documentId: id, step: "sunday_ad_1" });
    await owner.mutation(api.documents.setDocumentCategory, { caseId, documentId: id, category: "i140" });
    expect((await caseDocs(t, caseId))[0]).toMatchObject({ id, category: "i140" });
    expect((await caseDocs(t, caseId))[0]).not.toHaveProperty("step");

    const other = await createAuthenticatedContext(t, "Someone else");
    await expect(other.mutation(api.documents.setDocumentCategory, { caseId, documentId: id, category: "pwd" })).rejects.toThrow();
    expect((await caseDocs(t, caseId))[0]?.category).toBe("i140");
  });
});

describe("opening a saved document", () => {
  const STORAGE_ADDRESS = "https://example.convex.cloud/api/storage/0f0f0f0f-aaaa-bbbb-cccc-000000000000";
  const open = (who: { fetch: T["fetch"] }, caseId: string, documentId: string) =>
    who.fetch(`/case-file?${new URLSearchParams({ case: caseId, document: documentId })}`);

  /** A saved file whose row also holds an address from before, as the stored rows do. */
  async function saved() {
    const { t, owner, caseId } = await seed();
    await save(owner, caseId, await upload(t, 10));
    const doc = (await caseDocs(t, caseId))[0]!;
    expect(doc).not.toHaveProperty("url");
    await t.run((ctx) => ctx.db.patch(caseId, { documents: [{ ...doc, url: STORAGE_ADDRESS }] }));
    return { t, owner, caseId, id: doc.id, storageId: doc.storageId as Id<"_storage"> };
  }

  it("answers its owner with the bytes, kept by no cache", async () => {
    const { owner, caseId, id } = await saved();
    const r = await open(owner, caseId, id);
    expect(r.status).toBe(200);
    expect((await r.arrayBuffer()).byteLength).toBe(10);
    expect(r.headers.get("cache-control")).toBe("private, no-store");
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("content-disposition")).toBe("inline; filename*=UTF-8''letter.pdf");
  });

  it("gives nothing to a signed-out visitor, another account, or anyone once the case is deleted", async () => {
    const { t, owner, caseId, id } = await saved();
    const signedOut = await open(t, caseId, id);
    expect([signedOut.status, await signedOut.text()]).toEqual([401, "Sign in to open this file."]);
    const other = await open(await createAuthenticatedContext(t, "Someone else"), caseId, id);
    const missing = await open(owner, caseId, "doc-none");
    expect(other.status).toBe(404);
    // The same answer as a file that isn't there, so nobody learns the case exists.
    expect(await other.text()).toBe(await missing.text());
    await t.run((ctx) => ctx.db.patch(caseId, { deletedAt: Date.now() }));
    expect((await open(owner, caseId, id)).status).toBe(404);
  });

  it("no query, export or change log hands out the storage address, a row from before included", async () => {
    const { t, owner, caseId, id } = await saved();
    await t.run(async (ctx) => {
      const row = (await ctx.db.get(caseId))!;
      await ctx.db.insert("auditLogs", {
        userId: row.userId, tableName: "cases", documentId: caseId, action: "update", timestamp: Date.now(),
        changes: [{ field: "documents", oldValue: "[]", newValue: JSON.stringify(row.documents) }],
      });
    });
    await owner.mutation(api.cases.update, { id: caseId, positionTitle: "Senior engineer" });
    const answers = {
      get: await owner.query(api.cases.get, { id: caseId }),
      list: await owner.query(api.cases.list, {}),
      listByIds: await owner.query(api.cases.listByIds, { ids: [caseId] }),
      listFiltered: await owner.query(api.cases.listFiltered, {}),
      export: await owner.query(api.dataExport.getFullAccountData, {}),
    };
    for (const [name, answer] of Object.entries(answers)) expect(JSON.stringify(answer), name).not.toContain("/api/storage/");
    expect(answers.get?.documents[0]?.url).toBe(`/api/case-documents/${caseId}/${id}`);
    expect(calculateChanges(null, { documents: [{ id, url: STORAGE_ADDRESS }] })[0]?.newValue).not.toContain("storage");
  });

  it("the assistant reads a file's name and never an address or storage's id for it", async () => {
    const { owner, storageId } = await saved();
    for (const args of [{}, { returnAllFields: true }, { fields: ["employerName", "documents"] }]) {
      const said = JSON.stringify(await owner.query(api.chatCaseData.queryCases, args));
      expect(said).toContain("letter.pdf");
      expect(said).not.toContain("/api/storage/");
      expect(said).not.toContain(storageId);
    }
  });

  it("moving a file to a new copy deletes the one an old address opens, and the owner still opens it", async () => {
    const { t, owner, caseId, id, storageId } = await saved();
    expect(await t.action(internal.documents.renewCaseFiles, { dryRun: true })).toEqual({ found: 1, moved: 0, unreadable: 0 });
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).not.toBeNull();
    expect(await t.action(internal.documents.renewCaseFiles, { dryRun: false })).toEqual({ found: 1, moved: 1, unreadable: 0 });
    expect(await t.run((ctx) => ctx.storage.getUrl(storageId))).toBeNull();
    expect((await caseDocs(t, caseId))[0]).not.toHaveProperty("url");
    expect((await open(owner, caseId, id)).status).toBe(200);
    expect(await t.action(internal.documents.renewCaseFiles, { dryRun: false })).toEqual({ found: 0, moved: 0, unreadable: 0 });
  });
});

describe("a case's own document list", () => {
  const entry = (storageId: string) => ({
    id: "doc-1-abc",
    name: "theirs.pdf",
    url: "https://example.invalid/file",
    storageId,
    mimeType: "application/pdf",
    size: 10,
    uploadedAt: 1,
  });

  it("can't bring in a file through cases.update, so deleting the case can't delete someone else's file", async () => {
    const { t, owner, caseId } = await seed();
    const stranger = await upload(t);
    await expect(owner.mutation(api.cases.update, { id: caseId, documents: [entry(stranger)] })).rejects.toThrow();
    expect(await caseDocs(t, caseId)).toHaveLength(0);
  });

  it("can't bring in a file through cases.create", async () => {
    const { t } = await seed();
    const someone = await createAuthenticatedContext(t, "Someone");
    const stranger = await upload(t);
    await expect(
      someone.mutation(api.cases.create, {
        employerName: "Beta",
        positionTitle: "Analyst",
        documents: [entry(stranger)],
      }),
    ).rejects.toThrow();
  });

  it("keeps working when an update sends the case's own documents back unchanged", async () => {
    const { t, owner, caseId } = await seed();
    await save(owner, caseId, await upload(t));
    const docs = await caseDocs(t, caseId);
    await owner.mutation(api.cases.update, { id: caseId, documents: docs });
    expect(await caseDocs(t, caseId)).toEqual(docs);
  });
});

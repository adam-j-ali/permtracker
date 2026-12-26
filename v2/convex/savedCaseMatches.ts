/**
 * The PERM that may follow a saved case's wage request, told in the account's notifications, on both sides: a person's
 * own road and a firm's client case. The email, browser and Telegram follows look for the same PERM by the same rules
 * (convex/lib/pipelineMatch.ts, read through convex/lib/pipelineMatchReads.ts); a saved case watches its wage request
 * without any of them, so it never heard. Once a day, for every watched saved case whose DOL number is a PERM job's
 * wage request DOL has issued: each PERM told once, MATCH_CAP at most, none a case of the account already holds, and
 * none past the wage determination's last day. In the app only, never an email, and nothing is linked for the person.
 */
import { v } from "convex/values";

import { easternDay } from "./lib/time";
import { awaitsNextStep, stepOf } from "../src/lib/stepAfter";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { collectWatchableCases } from "./appCaseWatch";
import { raiseCaseNotice } from "./lib/caseChangeNotice";
import { dolNumberKey } from "./lib/dolCaseNumber";
import { matchFacts, matchLead, matchTitle } from "./lib/matchWords";
import { savedFactUseFor } from "./lib/savedFactUses";
import { MATCH_CAP, matchWindowOpen } from "./lib/pipelineMatch";
import { matchesToTell, REQUESTS_PER_RUN, wageRequests } from "./lib/pipelineMatchReads";

/** Watched saved cases still on an issued wage request or approved job order, with what each was told and what its account holds. */
export const issuedSavedRequests = internalQuery({
  args: {},
  returns: v.array(v.object({ caseId: v.id("cases"), pwdCaseNumber: v.string(), told: v.array(v.string()), held: v.array(v.string()) })),
  handler: async (ctx) => {
    const { rows } = await collectWatchableCases(ctx);
    const heldBy = new Map<Id<"users">, string[]>();
    for (const r of rows) heldBy.set(r.userId, [...(heldBy.get(r.userId) ?? []), r.caseNumber]);
    const out: { caseId: Id<"cases">; pwdCaseNumber: string; told: string[]; held: string[] }[] = [];
    for (const r of rows) {
      if (!r.liveStatus || !awaitsNextStep(r.caseNumber, r.liveStatus)) continue;
      // A seasonal filing's: only for an account that allows it (convex/lib/savedFactUses.ts).
      if (stepOf(r.caseNumber)!.id !== "perm" && !savedFactUseFor(await ctx.db.get("users", r.userId), "seasonalNext")) continue;
      const told = await ctx.db.query("savedCaseMatches").withIndex("by_case", (q) => q.eq("caseId", r.caseId)).take(MATCH_CAP * 4);
      const here = told.filter((m) => m.pwdCaseNumber === r.caseNumber).map((m) => m.permCaseNumber);
      if (here.length >= MATCH_CAP) continue;
      out.push({ caseId: r.caseId, pwdCaseNumber: r.caseNumber, told: here, held: heldBy.get(r.userId) ?? [] });
      if (out.length >= REQUESTS_PER_RUN) break;
    }
    return out;
  },
});

/** Tell one case about one PERM: the notification and the record that it was told, in one transaction. */
export const tell = internalMutation({
  args: { caseId: v.id("cases"), pwdCaseNumber: v.string(), permCaseNumber: v.string(), ownTitle: v.string(), firmTitle: v.string(), message: v.string() },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const c = await ctx.db.get(args.caseId);
    // Deleted, switched off or moved to another number since the read: nothing to tell.
    if (!c || c.deletedAt !== undefined || c.watchEnabled === false || dolNumberKey(c.caseNumber) !== args.pwdCaseNumber) return false;
    for await (const m of ctx.db.query("savedCaseMatches").withIndex("by_case", (q) => q.eq("caseId", args.caseId))) {
      if (m.permCaseNumber === args.permCaseNumber) return false;
    }
    await ctx.db.insert("savedCaseMatches", {
      userId: c.userId,
      caseId: c._id,
      pwdCaseNumber: args.pwdCaseNumber,
      permCaseNumber: args.permCaseNumber,
      toldAt: Date.now(),
    });
    await raiseCaseNotice(ctx, c, {
      title: c.ownRoad === true || c.ownCase === true ? args.ownTitle : args.firmTitle,
      message: args.message,
      previousStatus: "",
      newStatus: "",
      isFinal: false,
      changeType: "stage",
      email: false,
    });
    return true;
  },
});

export const sweep = internalAction({
  args: {},
  returns: v.object({ looked: v.number(), told: v.number() }),
  handler: async (ctx): Promise<{ looked: number; told: number }> => {
    const cases: { caseId: Id<"cases">; pwdCaseNumber: string; told: string[]; held: string[] }[] = await ctx.runQuery(
      internal.savedCaseMatches.issuedSavedRequests,
      {},
    );
    if (cases.length === 0) return { looked: 0, told: 0 };
    const requests = await wageRequests([...new Set(cases.map((c) => c.pwdCaseNumber))]);
    const today = easternDay();
    let told = 0;
    for (const c of cases) {
      const request = requests.get(c.pwdCaseNumber);
      if (!request || !matchWindowOpen(request.issuedOn, today, c.pwdCaseNumber)) continue;
      const picks = await matchesToTell(request, { told: new Set(c.told), watched: new Set(c.held), toldCount: c.told.length });
      for (const candidate of picks) {
        const step = stepOf(c.pwdCaseNumber)!;
        const f = matchFacts({ pwdCaseNumber: c.pwdCaseNumber, issuedOn: request.issuedOn, employerName: request.employerName, jobTitle: request.jobTitle, candidate });
        const went = await ctx.runMutation(internal.savedCaseMatches.tell, {
          caseId: c.caseId,
          pwdCaseNumber: c.pwdCaseNumber,
          permCaseNumber: candidate.caseNumber,
          ownTitle: matchTitle(c.pwdCaseNumber, { named: candidate.named }),
          firmTitle: matchTitle(c.pwdCaseNumber, { named: candidate.named, firm: true }),
          message: `${matchLead({ pwdCaseNumber: c.pwdCaseNumber, issuedOn: f.issuedOn, employerName: f.employerName, named: candidate.named })}: ${candidate.caseNumber}, filed ${f.filedOn}. ${
            candidate.named
              ? `DOL's record names your ${step.first} on this application.`
              : `${step.id === "perm" ? "DOL doesn't say which wage request it uses until it decides" : "We can't tell which wage request it uses"}, so check the number before you add it to the case.`
          }`,
        });
        if (went) told += 1;
      }
    }
    return { looked: cases.length, told };
  },
});

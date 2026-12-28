import { describe, it, expect } from "vitest";
import {
  createTestContext,
  createAuthenticatedContext,
  setupSchedulerTests,
  finishScheduledFunctions,
} from "../test-utils/convex";
import { api, internal } from "./_generated/api";

// USER PROFILE TESTS

describe("User Profile", () => {
  setupSchedulerTests();

  it("keeps the asylum interview's reminder where it stood when the court hearings' switch moves", async () => {
    const t = createTestContext();
    const authT = await createAuthenticatedContext(t, "Test User");
    await authT.mutation(api.users.ensureUserProfile, {});
    const own = async () => (await authT.query(api.users.currentUserProfile, {}))?.emailDeadlineReminderAsylum;

    await authT.mutation(api.users.updateUserProfile, { emailDeadlineReminderCourt: false });
    expect(await own()).toBe(true);
    await authT.mutation(api.users.updateUserProfile, { emailDeadlineReminderAsylum: false });
    await authT.mutation(api.users.updateUserProfile, { emailDeadlineReminderCourt: true });
    expect(await own()).toBe(false);
    await finishScheduledFunctions(t);
  });

  it("carries a court switch turned off before the interview had its own", async () => {
    const t = createTestContext();
    const authT = await createAuthenticatedContext(t, "Test User");
    const profileId = await authT.mutation(api.users.ensureUserProfile, {});
    await t.run((ctx) => ctx.db.patch(profileId!, { emailDeadlineReminderCourt: false }));
    await authT.mutation(api.users.updateUserProfile, { emailDeadlineReminderCourt: true });
    expect((await authT.query(api.users.currentUserProfile, {}))?.emailDeadlineReminderAsylum).toBe(false);
    await finishScheduledFunctions(t);
  });

  describe("ensureUserProfile", () => {
    it("creates a new profile for authenticated user", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      const profileId = await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      expect(profileId).toBeDefined();

      // Verify profile exists
      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile).toBeDefined();
      expect(profile?.emailNotificationsEnabled).toBe(true);
    });

    it("returns existing profile id if profile already exists", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      // Create profile first time
      const profileId1 = await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      // Call again - should return same id
      const profileId2 = await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      expect(profileId1).toBe(profileId2);
    });

    it("takes a calendar type's events off Google Calendar when it is switched off", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");
      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      await authT.mutation(api.users.updateUserProfile, { calendarSyncRecruitment: false });

      const jobs = await t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) =>
          j.name.includes("bulkDeleteEventsByType"),
        ),
      );
      expect(jobs).toHaveLength(1);
      const fields = (jobs[0]!.args[0] as { eventSchemaFields: string[] }).eventSchemaFields;
      // The recruitment preference's current slots and its retired one.
      expect(fields).toContain("recruitment_window_closes");
      expect(fields).toContain("recruitment_end");
      await finishScheduledFunctions(t);
    });

    it("schedules no cleanup when an unset appointment switch is set off: unset already counts as off", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");
      await authT.mutation(api.users.ensureUserProfile, {});
      // A profile saved before the appointment switches existed has neither: the appointments are opt-in, so unset
      // is off and nothing of theirs is on Google Calendar to take off.
      await t.run(async (ctx) => {
        const p = (await ctx.db.query("userProfiles").first())!;
        await ctx.db.patch(p._id, { calendarSyncBiometrics: undefined, calendarSyncInterviews: undefined });
      });
      await finishScheduledFunctions(t);

      await authT.mutation(api.users.updateUserProfile, { calendarSyncInterviews: false });
      const cleanups = await t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("bulkDeleteEventsByType")),
      );
      expect(cleanups).toHaveLength(0);
      await finishScheduledFunctions(t);
    });

    it("takes the interviews off Google Calendar when a switch turned on goes off", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");
      await authT.mutation(api.users.ensureUserProfile, {});
      await authT.mutation(api.users.updateUserProfile, { calendarSyncInterviews: true });
      await finishScheduledFunctions(t);

      await authT.mutation(api.users.updateUserProfile, { calendarSyncInterviews: false });

      const jobs = await t.run(async (ctx) =>
        (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) =>
          j.name.includes("bulkDeleteEventsByType"),
        ),
      );
      expect(jobs).toHaveLength(1);
      expect((jobs[0]!.args[0] as { eventSchemaFields: string[] }).eventSchemaFields).toEqual([
        "i485_interview",
        "consular_interview",
        "asylum_interview",
        "i130_interview",
      ]);
      await finishScheduledFunctions(t);
    });

    it("schedules no calendar cleanup when a type is switched on, or was already off", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");
      await authT.mutation(api.users.ensureUserProfile, {});
      await authT.mutation(api.users.updateUserProfile, { calendarSyncPwd: false });
      await finishScheduledFunctions(t);
      const before = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).length);

      await authT.mutation(api.users.updateUserProfile, { calendarSyncPwd: false });
      await authT.mutation(api.users.updateUserProfile, { calendarSyncPwd: true });

      const after = await t.run(async (ctx) => (await ctx.db.system.query("_scheduled_functions").collect()).length);
      expect(after).toBe(before);
    });

    it("makes nothing for a session that has ended", async () => {
      const t = createTestContext();

      expect(await t.mutation(api.users.ensureUserProfile, {})).toBeNull();
      expect(await t.run((ctx) => ctx.db.query("userProfiles").collect())).toEqual([]);
    });

    // Sep 28 2026: "Delete now" purged the account while the browser was still
    // signed in, the client's safety net asked for a profile, and a fresh one
    // was created for the deleted account (three orphans in production), which
    // also opened the onboarding wizard behind the sign-out overlay.
    it("creates nothing for a session whose user record is gone", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Gone User");
      await t.run(async (ctx) => {
        await ctx.db.delete(authT.userId);
      });

      const profileId = await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      expect(profileId).toBeNull();
      const count = await t.run(async (ctx) => (await ctx.db.query("userProfiles").collect()).length);
      expect(count).toBe(0);
    });

    it("creates nothing for an account scheduled for deletion", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Leaving User");
      await t.run(async (ctx) => {
        await ctx.db.patch(authT.userId, { deletedAt: Date.now() + 30 * 86_400_000 });
      });

      const profileId = await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      expect(profileId).toBeNull();
    });

    it("purges profiles whose user is gone, dry run first", async () => {
      const t = createTestContext();
      const kept = await createAuthenticatedContext(t, "Kept User");
      const gone = await createAuthenticatedContext(t, "Gone User");
      await kept.mutation(api.users.ensureUserProfile, {});
      await gone.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);
      await t.run(async (ctx) => {
        await ctx.db.delete(gone.userId);
      });

      const dry = await t.mutation(internal.users.purgeOrphanProfiles, {});
      expect(dry.applied).toBe(false);
      expect(dry.orphans).toHaveLength(1);
      const profiles = async () => t.run(async (ctx) => (await ctx.db.query("userProfiles").collect()).length);
      expect(await profiles()).toBe(2);

      const done = await t.mutation(internal.users.purgeOrphanProfiles, { apply: true });
      expect(done.orphans).toEqual(dry.orphans);
      expect(await profiles()).toBe(1);
      expect(await kept.query(api.users.currentUserProfile, {})).not.toBeNull();
    });

    it("does not onboard an account scheduled for deletion", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Leaving User");
      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);
      expect(await authT.query(api.onboarding.getOnboardingState, {})).not.toBeNull();

      await t.run(async (ctx) => {
        const profile = await ctx.db
          .query("userProfiles")
          .withIndex("by_user_id", (q) => q.eq("userId", authT.userId))
          .unique();
        await ctx.db.patch(profile!._id, { deletedAt: Date.now() + 30 * 86_400_000 });
      });

      expect(await authT.query(api.onboarding.getOnboardingState, {})).toBeNull();
    });

    it("copies name from users table to fullName in profile", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "John Doe");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      // Verify fullName was copied from user.name
      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile?.fullName).toBe("John Doe");
    });

    it("copies image from users table to profilePhotoUrl in profile", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      // Set image on the user (simulating Google OAuth)
      const user = await authT.query(api.users.currentUser, {});
      await authT.run(async (ctx) => {
        await ctx.db.patch(user!._id, {
          image: "https://lh3.googleusercontent.com/test-photo.jpg",
        });
      });

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      // Verify profilePhotoUrl was copied from user.image
      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile?.profilePhotoUrl).toBe(
        "https://lh3.googleusercontent.com/test-photo.jpg"
      );
    });
  });

  describe("updateUserProfile", () => {
    it("updates profile fields", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      // Create profile
      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      // Update profile
      await authT.mutation(api.users.updateUserProfile, {
        emailNotificationsEnabled: false,
      });
      await finishScheduledFunctions(t);

      // Verify updates
      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile?.emailNotificationsEnabled).toBe(false);
    });

    it("rejects unauthenticated users", async () => {
      const t = createTestContext();

      await expect(
        t.mutation(api.users.updateUserProfile, { emailNotificationsEnabled: true })
      ).rejects.toThrow();
    });

    it("auto-creates profile if it does not exist (upsert)", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");
      // Don't create profile first - updateUserProfile should auto-create

      await authT.mutation(api.users.updateUserProfile, {
        emailNotificationsEnabled: false,
      });
      await finishScheduledFunctions(t);

      // Verify profile was auto-created with the update applied
      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile).toBeDefined();
      expect(profile?.emailNotificationsEnabled).toBe(false);
      // Should also copy name from auth
      expect(profile?.fullName).toBe("Test User");
    });

    it("saves the privacy mask switch, unset until the account turns it on", async () => {
      // Arrange
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");
      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);
      const before = await authT.query(api.users.currentUserProfile, {});

      // Act
      await authT.mutation(api.users.updateUserProfile, { privacyModeEnabled: true });
      const on = await authT.query(api.users.currentUserProfile, {});
      await authT.mutation(api.users.updateUserProfile, { privacyModeEnabled: false });
      const off = await authT.query(api.users.currentUserProfile, {});

      // Assert
      expect(before?.privacyModeEnabled).toBeUndefined();
      expect(on?.privacyModeEnabled).toBe(true);
      expect(off?.privacyModeEnabled).toBe(false);
    });
  });
});

// PUSH SUBSCRIPTION TESTS

describe("Push Subscriptions", () => {
  setupSchedulerTests();

  const validSubscription = JSON.stringify({
    endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
    keys: {
      p256dh: "test-p256dh-key",
      auth: "test-auth-key",
    },
  });

  describe("savePushSubscription", () => {
    it("saves valid push subscription", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      // Create profile first
      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      // Save subscription
      const result = await authT.mutation(api.users.savePushSubscription, {
        subscription: validSubscription,
      });
      await finishScheduledFunctions(t);

      expect(result.success).toBe(true);

      // Verify profile was updated
      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile?.pushNotificationsEnabled).toBe(true);
      expect(profile?.pushSubscription).toBe(validSubscription);
    });

    it("rejects invalid JSON subscription", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      await expect(
        authT.mutation(api.users.savePushSubscription, {
          subscription: "not-valid-json",
        })
      ).rejects.toThrow("not valid JSON");
    });

    it("rejects subscription missing required fields", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      const invalidSubscription = JSON.stringify({
        endpoint: "https://example.com",
        // Missing keys
      });

      await expect(
        authT.mutation(api.users.savePushSubscription, {
          subscription: invalidSubscription,
        })
      ).rejects.toThrow("missing required fields");
    });
  });

  describe("removePushSubscription", () => {
    it("removes push subscription and disables push notifications", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      // Create profile and add subscription
      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);
      await authT.mutation(api.users.savePushSubscription, {
        subscription: validSubscription,
      });
      await finishScheduledFunctions(t);

      // Remove subscription
      const result = await authT.mutation(api.users.removePushSubscription, {});
      await finishScheduledFunctions(t);

      expect(result.success).toBe(true);

      // Verify subscription was removed
      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile?.pushNotificationsEnabled).toBe(false);
      expect(profile?.pushSubscription).toBeUndefined();
    });
  });
});

// ACCOUNT DELETION TESTS

describe("Account Deletion", () => {
  setupSchedulerTests();

  describe("requestAccountDeletion", () => {
    it("sets deletedAt 30 days in future", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      // Create profile
      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      const beforeRequest = Date.now();

      // Request deletion
      const result = await authT.mutation(api.users.requestAccountDeletion, {});
      await finishScheduledFunctions(t);

      expect(result.success).toBe(true);
      expect(result.deletionDate).toBeDefined();

      // Verify deletion date is approximately 30 days in future
      const thirtyDaysMs = 30 * 24 * 60 * 60 * 1000;
      expect(result.deletionDate).toBeGreaterThanOrEqual(
        beforeRequest + thirtyDaysMs - 1000
      );
      expect(result.deletionDate).toBeLessThanOrEqual(
        Date.now() + thirtyDaysMs + 1000
      );
    });

    it("sends at most three deletion emails a day however often it's asked for and cancelled, and never refuses the deletion", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");
      await authT.mutation(api.users.ensureUserProfile, {});
      const jobs = () => t.run(async (ctx) => ctx.db.system.query("_scheduled_functions").collect());

      for (let i = 0; i < 5; i++) {
        await authT.mutation(api.users.requestAccountDeletion, {});
        await authT.mutation(api.users.cancelAccountDeletion, {});
      }
      // Asked twice with no cancel between: the first purge job goes with the date it was for.
      await authT.mutation(api.users.requestAccountDeletion, {});
      expect((await authT.mutation(api.users.requestAccountDeletion, {})).success).toBe(true);

      const all = await jobs();
      expect(all.filter((j) => j.name.includes("sendAccountDeletionEmail"))).toHaveLength(3);
      expect(all.filter((j) => j.name.includes("cleanupAndPurge") && j.state.kind === "pending")).toHaveLength(1);
      await finishScheduledFunctions(t);
    });

    it("sets deletedAt on user profile", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      await authT.mutation(api.users.requestAccountDeletion, {});
      await finishScheduledFunctions(t);

      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile?.deletedAt).toBeDefined();
      expect(profile?.deletedAt).toBeGreaterThan(Date.now());
    });

    it("sets deletedAt on users table", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      await authT.mutation(api.users.requestAccountDeletion, {});
      await finishScheduledFunctions(t);

      const user = await authT.query(api.users.currentUser, {});
      expect(user?.deletedAt).toBeDefined();
      expect(user?.deletedAt).toBeGreaterThan(Date.now());
    });

    it("rejects unauthenticated users", async () => {
      const t = createTestContext();

      await expect(
        t.mutation(api.users.requestAccountDeletion, {})
      ).rejects.toThrow();
    });

    it("throws error if profile does not exist", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");
      // Don't create profile

      await expect(
        authT.mutation(api.users.requestAccountDeletion, {})
      ).rejects.toThrow("User profile not found");
    });

    it("returns message with deletion date", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      const result = await authT.mutation(api.users.requestAccountDeletion, {});

      expect(result.message).toContain("permanently deleted after");
    });
  });

  describe("cancelAccountDeletion", () => {
    it("clears deletedAt successfully", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      // Create profile and request deletion
      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);
      await authT.mutation(api.users.requestAccountDeletion, {});
      await finishScheduledFunctions(t);

      // Verify deletedAt is set
      let profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile?.deletedAt).toBeDefined();

      // Cancel deletion
      const result = await authT.mutation(api.users.cancelAccountDeletion, {});
      await finishScheduledFunctions(t);

      expect(result.success).toBe(true);

      // Verify deletedAt is cleared
      profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile?.deletedAt).toBeUndefined();
    });

    it("clears deletedAt on users table", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);
      await authT.mutation(api.users.requestAccountDeletion, {});
      await finishScheduledFunctions(t);

      await authT.mutation(api.users.cancelAccountDeletion, {});
      await finishScheduledFunctions(t);

      const user = await authT.query(api.users.currentUser, {});
      expect(user?.deletedAt).toBeUndefined();
    });

    it("throws error if no deletion scheduled", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      // Try to cancel without requesting deletion first
      await expect(
        authT.mutation(api.users.cancelAccountDeletion, {})
      ).rejects.toThrow("No deletion scheduled");
    });

    it("throws error if grace period has expired", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      // Manually set deletedAt to past date (simulating expired grace period)
      const profile = await authT.query(api.users.currentUserProfile, {});
      await authT.run(async (ctx) => {
        await ctx.db.patch(profile!._id, {
          deletedAt: Date.now() - 1000, // 1 second ago
        });
      });

      await expect(
        authT.mutation(api.users.cancelAccountDeletion, {})
      ).rejects.toThrow("Grace period has expired");
    });

    it("rejects unauthenticated users", async () => {
      const t = createTestContext();

      await expect(
        t.mutation(api.users.cancelAccountDeletion, {})
      ).rejects.toThrow();
    });
  });

  describe("prepareImmediateDeletion (internal)", () => {
    it("sets deletedAt to past when deletion is scheduled", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);
      await authT.mutation(api.users.requestAccountDeletion, {});
      await finishScheduledFunctions(t);

      // Get the user ID
      const user = await authT.query(api.users.currentUser, {});
      expect(user).not.toBeNull();

      // Call prepareImmediateDeletion
      const result = await authT.run(async (ctx) => {
        return await ctx.runMutation(internal.users.prepareImmediateDeletion, {
          userId: user!._id,
        });
      });
      await finishScheduledFunctions(t);

      expect(result.email).toBeDefined();
      expect(result.userName).toBeDefined();

      // Verify deletedAt is now in the past
      const updatedUser = await authT.run(async (ctx) => {
        return await ctx.db.get(user!._id);
      }) as { deletedAt?: number } | null;
      expect(updatedUser?.deletedAt).toBeLessThan(Date.now());
    });

    it("throws error if no deletion is scheduled", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      const user = await authT.query(api.users.currentUser, {});

      await expect(
        authT.run(async (ctx) => {
          return await ctx.runMutation(internal.users.prepareImmediateDeletion, {
            userId: user!._id,
          });
        })
      ).rejects.toThrow("No deletion scheduled");
    });

    it("throws error if profile does not exist", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      // Don't create profile
      const user = await authT.query(api.users.currentUser, {});

      await expect(
        authT.run(async (ctx) => {
          return await ctx.runMutation(internal.users.prepareImmediateDeletion, {
            userId: user!._id,
          });
        })
      ).rejects.toThrow("User profile not found");
    });

    it("throws error if grace period has expired", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      const profile = await authT.query(api.users.currentUserProfile, {});

      // Manually set deletedAt to past
      await authT.run(async (ctx) => {
        await ctx.db.patch(profile!._id, {
          deletedAt: Date.now() - 1000,
        });
      });

      const user = await authT.query(api.users.currentUser, {});

      await expect(
        authT.run(async (ctx) => {
          return await ctx.runMutation(internal.users.prepareImmediateDeletion, {
            userId: user!._id,
          });
        })
      ).rejects.toThrow("Grace period has expired");
    });

    it("returns user email and name", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);
      await authT.mutation(api.users.requestAccountDeletion, {});
      await finishScheduledFunctions(t);

      const user = await authT.query(api.users.currentUser, {});

      const result = await authT.run(async (ctx) => {
        return await ctx.runMutation(internal.users.prepareImmediateDeletion, {
          userId: user!._id,
        });
      });

      expect(result.userName).toBeTruthy();
    });

    it("clears scheduledDeletionJobId on profile", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);
      await authT.mutation(api.users.requestAccountDeletion, {});
      await finishScheduledFunctions(t);

      const user = await authT.query(api.users.currentUser, {});

      await authT.run(async (ctx) => {
        return await ctx.runMutation(internal.users.prepareImmediateDeletion, {
          userId: user!._id,
        });
      });
      await finishScheduledFunctions(t);

      // Profile should have scheduledDeletionJobId cleared
      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile?.scheduledDeletionJobId).toBeUndefined();
    });
  });
});

// CURRENT USER QUERIES

describe("Current User Queries", () => {
  setupSchedulerTests();

  describe("currentUser", () => {
    it("returns null for unauthenticated user", async () => {
      const t = createTestContext();

      const user = await t.query(api.users.currentUser, {});
      expect(user).toBeNull();
    });

    it("returns user for authenticated user", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      const user = await authT.query(api.users.currentUser, {});
      expect(user).toBeDefined();
      expect(user?.name).toBe("Test User");
    });
  });

  describe("currentUserProfile", () => {
    it("returns null for unauthenticated user", async () => {
      const t = createTestContext();

      const profile = await t.query(api.users.currentUserProfile, {});
      expect(profile).toBeNull();
    });

    it("returns null if profile does not exist", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile).toBeNull();
    });

    it("returns profile if it exists", async () => {
      const t = createTestContext();
      const authT = await createAuthenticatedContext(t, "Test User");

      await authT.mutation(api.users.ensureUserProfile, {});
      await finishScheduledFunctions(t);

      const profile = await authT.query(api.users.currentUserProfile, {});
      expect(profile).toBeDefined();
      expect(profile?.emailNotificationsEnabled).toBe(true);
    });
  });
});

/**
 * The sign-up form's server checks, reached through the Password provider's own options. Production masks
 * a plain Error as "Server Error", which the sign-up page reads as "this email already has an account", so
 * every refusal here must be a ConvexError that keeps its words (Nov 4 2026: a refused name said the
 * wrong thing).
 */
import { describe, expect, it, vi } from "vitest";
import { ConvexError } from "convex/values";

const captured: { options?: Record<string, (...a: never[]) => unknown> } = {};

vi.mock("@convex-dev/auth/providers/Password", () => ({
  // The real provider keeps its config under `options`, with the credentials `authorize` there, which
  // auth.ts wraps with the security-check guard.
  Password: (options: Record<string, (...a: never[]) => unknown>) => {
    captured.options = options;
    return { id: "password", options: { ...options, authorize: async () => null } };
  },
}));
vi.mock("@convex-dev/auth/server", () => ({
  convexAuth: () => ({ auth: {}, signIn: {}, signOut: {}, store: {}, isAuthenticated: {} }),
}));
vi.mock("@auth/core/providers/google", () => ({ default: (options: unknown) => ({ id: "google", options }) }));
vi.mock("../ResendOTP", () => ({ ResendOTP: {} }));
vi.mock("../ResendPasswordReset", () => ({ ResendPasswordReset: {} }));

await import("../auth");

const profile = (params: Record<string, unknown>) =>
  (captured.options!.profile as unknown as (p: Record<string, unknown>) => Record<string, unknown>)(params);
const passwordRules = (password: string | undefined) =>
  (captured.options!.validatePasswordRequirements as unknown as (p: string | undefined) => void)(password);

describe("the sign-up form's server checks", () => {
  it("refuses a name the rules don't allow with a ConvexError that keeps its reason", () => {
    let thrown: unknown;
    try {
      profile({ email: "a@example.test", name: "Visit https://spam.example now" });
    } catch (e) {
      thrown = e;
    }
    expect(thrown).toBeInstanceOf(ConvexError);
    expect(String((thrown as ConvexError<string>).data)).not.toBe("");
  });

  it("accepts a real name and lowercases the address", () => {
    expect(profile({ email: " Jane@Example.TEST ", name: "Jane Doe" })).toMatchObject({
      email: "jane@example.test",
      name: "Jane Doe",
    });
  });

  it("refuses an address that isn't one with a ConvexError that says so, before it can become an account id", () => {
    // Nov 30 2026: the hook trimmed and lowercased whatever came, so "" became an account id and a missing address
    // threw a plain TypeError, which production masks as "Server Error" and the page reads as "already has an account".
    // Every password flow runs this hook, so all 101 password accounts were read first: none fails the shape.
    for (const email of ["", "   ", "not-an-address", "a@b", "two words@example.test", undefined, 42]) {
      let thrown: unknown;
      try {
        profile({ email, name: "Jane Doe" });
      } catch (e) {
        thrown = e;
      }
      expect(thrown, String(email)).toBeInstanceOf(ConvexError);
      expect(String((thrown as ConvexError<string>).data)).toBe("Enter a valid email address");
    }
  });

  it("refuses a huge address at once, without running the shape test over it", () => {
    const started = Date.now();
    expect(() => profile({ email: "a@" + ".".repeat(80_000) + "@", name: "Jane Doe" })).toThrow(ConvexError);
    expect(() => profile({ email: "x".repeat(250) + "@example.test", name: "Jane Doe" })).toThrow(ConvexError);
    // The unguarded pattern took 8.2 s on 80,000 characters; 2 s still catches it on a busy machine.
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("refuses an emoji name and a 5,000-word one with their reasons", () => {
    for (const name of ["Jane 🚀 Doe", "word ".repeat(5000)]) {
      let thrown: unknown;
      try {
        profile({ email: "jane@example.test", name });
      } catch (e) {
        thrown = e;
      }
      expect(thrown).toBeInstanceOf(ConvexError);
      expect(String((thrown as ConvexError<string>).data)).not.toBe("");
    }
  });

  it("refuses a short password with a ConvexError too", () => {
    expect(() => passwordRules("short")).toThrow(ConvexError);
    // Eight spaces made an account until Nov 26 2026; a passphrase keeps its spaces.
    expect(() => passwordRules("        ")).toThrow(ConvexError);
    expect(() => passwordRules("correct horse battery")).not.toThrow();
    expect(() => passwordRules(undefined)).not.toThrow();
  });
});

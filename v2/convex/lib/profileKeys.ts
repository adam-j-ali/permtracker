import type { Doc } from "../_generated/dataModel";

/** A profile without its connected Google account's keys, which only the server uses: no browser and no other account gets them. */
export function withoutGoogleKeys(profile: Doc<"userProfiles">) {
  const { googleAccessToken: _access, googleRefreshToken: _refresh, googleTokenExpiry: _expiry, googleScopes: _scopes, ...rest } = profile;
  return rest;
}

"use client";

import { Component, type ReactNode } from "react";

import { isAuthError } from "@/components/error/auth-error";
import { RouteError } from "@/components/error/RouteError";
import { APP_BODY_ATTRIBUTE } from "@/lib/auth/timeUpBoot";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { LeavingScreen } from "./LeavingScreen";

/**
 * A read refused in the app's own frame (its header, a banner) has no error screen nearer than the one that replaces the
 * whole document, SessionKeeper with it. Any other fault goes on up to that one.
 */
class RefusedRead extends Component<{ children: ReactNode }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!isAuthError(error.message)) throw error;
    return <RouteError error={error} reset={() => {}} />;
  }
}

/**
 * The app, for as long as somebody is signed in. The moment they leave, all of it comes off the screen at once: nothing
 * asks the database again with a session that's gone, no part can fail or flash on the way out, and no part has to know
 * about signing out by itself.
 */
export function WhileSignedIn({ children }: { children: ReactNode }) {
  const { leavingWhy } = useAuthContext();
  if (leavingWhy) return <LeavingScreen why={leavingWhy} />;
  return (
    <>
      <LeavingScreen why="idle" className="time-up-only" />
      <div className="contents" {...{ [APP_BODY_ATTRIBUTE]: "" }}>
        <RefusedRead>{children}</RefusedRead>
      </div>
    </>
  );
}

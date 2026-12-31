/**
 * Whether this page is on its way out of the app: a sign-out, a session that ended, an account being deleted. Set in the
 * same moment the way out starts (AuthContext's beginSignOut), so code outside React and an effect's clean-up in the
 * very next render read the truth.
 */
let leaving = false;

export const setLeaving = (on: boolean): void => {
  leaving = on;
};

export const isLeaving = (): boolean => leaving;

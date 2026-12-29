/** Whether apps may sign in: Convex env `CONNECTOR_SIGN_IN_OPEN`, set once its Privacy Policy sentence is live. */
export const connectorOpen = (): boolean => process.env.CONNECTOR_SIGN_IN_OPEN === "on";

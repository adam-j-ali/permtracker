/** The webhook samples the docs print and a sandbox key is answered with. Pure. */
export const SAMPLE_ENDPOINT_ID = "jd7abc123def456ghi789";

export const SAMPLE_DELIVERIES = {
  deliveries: [
    {
      id: "js7abc123def456ghi790",
      type: "case.status_changed",
      status: "pending",
      attempts: 2,
      lastStatusCode: 500,
      lastError: "answered 500",
      createdAt: 1764003600000,
      deliveredAt: null,
      nextAttemptAt: 1764003960000,
    },
    {
      id: "js7abc123def456ghi789",
      type: "bulletin.published",
      status: "delivered",
      attempts: 1,
      lastStatusCode: 200,
      lastError: null,
      createdAt: 1764000000000,
      deliveredAt: 1764000001000,
      nextAttemptAt: null,
    },
  ],
  next: null,
};

/** What a rotation says beside the new secret. */
export const ROTATED_NOTE =
  "This is the only time the new secret is shown. Until previousSecretUntil every delivery is signed with the old secret too, so put the new one on your server before then.";

export const SAMPLE_ROTATED = { id: SAMPLE_ENDPOINT_ID, secret: "whsec_shown_once", previousSecretUntil: 1764090000000, note: ROTATED_NOTE };

export const SAMPLE_QUEUED = { id: "js7abc123def456ghi791", status: "pending" };

/**
 * The Chrome extension's store listing, once the Chrome Web Store publishes it. Null until then: every page that offers
 * the extension reads it here, so none sends a person to add something they can't get yet.
 */
export const CHROME_STORE_URL: string | null = null;

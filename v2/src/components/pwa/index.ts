/**
 * The installed app:
 * - ServiceWorkerRegistration: the signed-in app's push repair and the old worker's clean-up (Serwist registers
 *   the worker itself, on every page);
 * - useInstallPrompt: what this browser can do to add PERM Tracker to its home screen (the /app page, Settings).
 */

export { ServiceWorkerRegistration } from "./ServiceWorkerRegistration";

export { useInstallPrompt } from "./InstallPrompt";

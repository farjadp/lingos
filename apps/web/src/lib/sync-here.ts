/**
 * Sync needs the strict content policy of the static build and a sync server at the app's own address. The app with its
 * own server and admin has neither. `static/sync-here.ts` takes the place of this file in the static build.
 */
export const SYNC_HERE: boolean = false;
/** Changes with each version, so that after an update sync tries again what the older one could not read. */
export const APP_VERSION: string = "server";

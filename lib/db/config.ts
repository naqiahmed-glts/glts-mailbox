/**
 * Database connection settings, shared by the app, drizzle-kit and scripts.
 *
 * INBOX_DATABASE_URL / INBOX_DATABASE_AUTH_TOKEN take priority over TURSO_*:
 * the Vercel Turso integration rewrites TURSO_* to a fresh per-deployment
 * branch ("dpl-…"), so data written there vanishes on the next deploy.
 */
export function getDatabaseConfig(): { url: string; authToken: string | undefined } {
  const url = process.env.INBOX_DATABASE_URL || process.env.TURSO_DATABASE_URL;

  // On Vercel a local SQLite file is temporary and per-instance; fail instead of losing data.
  if (process.env.VERCEL && !url) {
    throw new Error("INBOX_DATABASE_URL is not set. Add it in Vercel → Settings → Environment Variables.");
  }

  return {
    url: url ?? "file:local.db",
    // Blank counts as unset: drizzle-kit rejects an empty token, even for a local file.
    authToken:
      (process.env.INBOX_DATABASE_URL ? process.env.INBOX_DATABASE_AUTH_TOKEN : process.env.TURSO_AUTH_TOKEN) || undefined,
  };
}

/** Hostname only (never credentials), for build logs and the admin panel. */
export function describeDatabase(): string {
  const { url } = getDatabaseConfig();
  return url.startsWith("file:") ? url : new URL(url).host;
}

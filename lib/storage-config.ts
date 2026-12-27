export type R2Config = { endpoint: string; bucket: string; accessKeyId: string; secretAccessKey: string };

const NAMES = ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"] as const;

/**
 * Where email files are kept: a private Cloudflare R2 bucket when the R2_* values
 * are set, otherwise null for the folder on this computer.
 */
export function getStorageConfig(): R2Config | null {
  const missing = NAMES.filter((name) => !process.env[name]?.trim());
  if (missing.length === NAMES.length) {
    // On Vercel local files are temporary; fail instead of losing attachments.
    if (process.env.VERCEL) throw new Error(`File storage is not set up. Add ${NAMES.join(", ")} in Vercel.`);
    return null;
  }
  // A typo must not quietly send files to the wrong place.
  if (missing.length > 0) throw new Error(`File storage is only partly set up. Missing: ${missing.join(", ")}`);

  const [endpoint, bucket, accessKeyId, secretAccessKey] = NAMES.map((name) => (process.env[name] as string).trim());
  const url = new URL(endpoint);
  if (url.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error("R2_ENDPOINT must start with https://");
  }
  // The dashboard shows the address with the bucket name at the end; only the host matters.
  return { endpoint: url.origin, bucket, accessKeyId, secretAccessKey };
}

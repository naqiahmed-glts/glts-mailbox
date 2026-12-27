import { createHash } from "node:crypto";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { AwsClient } from "aws4fetch";
import { getStorageConfig, type R2Config } from "@/lib/storage-config";

/** Private key → bytes storage. Keys are built by our own code, never taken from a request. */
export type FileStorage = {
  read(key: string): Promise<Buffer | null>;
  write(key: string, content: Uint8Array): Promise<void>;
  size(key: string): Promise<number | null>;
  remove(key: string): Promise<void>;
  /** Short-lived links straight to the storage; null when files go through the app. */
  links: {
    download(key: string, options: { contentType: string; disposition: string }): Promise<string>;
    /** Accepts exactly `size` bytes, so a link can't be used to store something bigger. */
    upload(key: string, size: number): Promise<string>;
  } | null;
};

const DOWNLOAD_LINK_SECONDS = 5 * 60;
const UPLOAD_LINK_SECONDS = 15 * 60;

/** Files in a private folder on this computer (ATTACHMENTS_DIR, default .attachments). */
export function folderStorage(): FileStorage {
  const target = (key: string) => {
    if (!/^[\w-]+(\/[\w-]+)+$/.test(key)) throw new Error("Invalid file reference");
    return path.join(path.resolve(/*turbopackIgnore: true*/ process.env.ATTACHMENTS_DIR || ".attachments"), key);
  };
  const orNull = (error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return null;
    throw error;
  };
  return {
    read: (key) => readFile(target(key)).catch(orNull),
    size: async (key) => (await stat(target(key)).catch(orNull))?.size ?? null,
    remove: (key) => rm(target(key), { force: true }),
    async write(key, content) {
      const file = target(key);
      await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      await writeFile(`${file}.part`, content, { mode: 0o600 });
      await rename(`${file}.part`, file);
    },
    links: null,
  };
}

type StorageRequest = { method: string; headers?: Record<string, string>; body?: Uint8Array<ArrayBuffer> };

const RETRIES = 3;

export function r2Storage({ endpoint, bucket, accessKeyId, secretAccessKey }: R2Config): FileStorage {
  const client = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" });
  const address = (key: string) => `${endpoint}/${bucket}/${key}`;

  async function send(key: string, { method, headers, body }: StorageRequest): Promise<Response> {
    for (let attempt = 0; ; attempt += 1) {
      const signed = await client.sign(address(key), { method, headers });
      // Not fetch(signed): Next.js sends the body of a Request object as a stream
      // without its length, and R2 refuses that (411) for all but small files.
      const response = await fetch(signed.url, { method, headers: signed.headers, body, signal: AbortSignal.timeout(60_000) });
      if (attempt === RETRIES || (response.status < 500 && response.status !== 429)) return response;
      await new Promise((resolve) => setTimeout(resolve, 100 * 2 ** attempt));
    }
  }

  async function request(key: string, init: StorageRequest, allowed: number[] = []) {
    const response = await send(key, init);
    if (response.ok || allowed.includes(response.status)) return response;
    // The code (e.g. AccessDenied) says what to fix; the rest may repeat request details.
    const code = /<Code>(\w+)<\/Code>/.exec(await response.text())?.[1] ?? "";
    throw new Error(`File storage: ${init.method} failed (${response.status}${code ? ` ${code}` : ""})`);
  }

  async function link(key: string, method: string, seconds: number, query: Record<string, string>, headers = {}) {
    const url = new URL(address(key));
    url.searchParams.set("X-Amz-Expires", String(seconds));
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    const signed = await client.sign(url, { method, headers, aws: { signQuery: true, allHeaders: true } });
    return signed.url;
  }

  return {
    async read(key) {
      const response = await request(key, { method: "GET" }, [404]);
      return response.status === 404 ? null : Buffer.from(await response.arrayBuffer());
    },
    async size(key) {
      const response = await request(key, { method: "HEAD" }, [404]);
      return response.status === 404 ? null : Number(response.headers.get("content-length"));
    },
    async write(key, content) {
      const digest = (name: string) => createHash(name).update(content).digest("hex");
      const response = await request(key, {
        method: "PUT",
        body: new Uint8Array(content),
        // Signed, so the storage refuses bytes that changed on the way.
        headers: { "x-amz-content-sha256": digest("sha256") },
      });
      const etag = response.headers.get("etag")?.replace(/"/g, "");
      if (etag && /^[0-9a-f]{32}$/.test(etag) && etag !== digest("md5")) {
        throw new Error("File storage: the stored file differs from the original");
      }
    },
    async remove(key) {
      await request(key, { method: "DELETE" }, [404]);
    },
    links: {
      download: (key, { contentType, disposition }) =>
        link(key, "GET", DOWNLOAD_LINK_SECONDS, {
          "response-content-type": contentType,
          "response-content-disposition": disposition,
        }),
      upload: (key, size) => link(key, "PUT", UPLOAD_LINK_SECONDS, {}, { "content-length": String(size) }),
    },
  };
}

export function getFileStorage(): FileStorage {
  const config = getStorageConfig();
  return config ? r2Storage(config) : folderStorage();
}

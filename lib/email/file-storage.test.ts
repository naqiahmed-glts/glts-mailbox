import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { startFakeR2 } from "@/lib/testing/fake-r2";
import { getStorageConfig } from "@/lib/storage-config";
import { fileKey, hashOf, saveAttachmentFile } from "./attachment-store";
import { folderStorage, r2Storage } from "./file-storage";
import { loadUploads, removeUploads, UploadError } from "./uploads";

const text = (value: string) => new TextEncoder().encode(value);

test("both storages keep, find and remove files", async (t) => {
  process.env.ATTACHMENTS_DIR = await mkdtemp(path.join(tmpdir(), "files-"));
  const fake = await startFakeR2();
  t.after(fake.close);
  for (const storage of [folderStorage(), r2Storage(fake.config)]) {
    assert.equal(await storage.read("aa/bb"), null);
    assert.equal(await storage.size("aa/bb"), null);
    await storage.write("aa/bb", text("hello"));
    assert.equal(await storage.size("aa/bb"), 5);
    assert.equal((await storage.read("aa/bb"))?.toString(), "hello");
    await storage.remove("aa/bb");
    await storage.remove("aa/bb");
    assert.equal(await storage.read("aa/bb"), null);
  }
  await assert.rejects(async () => folderStorage().read("../secret"), /Invalid/);
});

test("larger files are sent with their length, also through Next.js's fetch", async (t) => {
  const fake = await startFakeR2();
  t.after(fake.close);
  // Next.js replaces fetch and passes the body of a Request object on as a stream.
  const original = globalThis.fetch;
  t.after(() => void (globalThis.fetch = original));
  globalThis.fetch = (input, init) =>
    input instanceof Request
      ? original(input.url, { method: input.method, headers: input.headers, body: input.body, duplex: "half" } as RequestInit)
      : original(input, init);
  const content = new Uint8Array(300_000).fill(7);
  await r2Storage(fake.config).write("aa/bb", content);
  assert.equal(fake.files.get("aa/bb")?.byteLength, content.byteLength);
});

test("the same content is uploaded once, under its hash", async (t) => {
  const fake = await startFakeR2();
  t.after(fake.close);
  const storage = r2Storage(fake.config);
  const hash = await saveAttachmentFile(text("report"), storage);
  assert.equal(await saveAttachmentFile(text("report"), storage), hash);
  assert.deepEqual([...fake.files.keys()], [fileKey(hashOf(text("report")))]);
  assert.equal(fake.requests.filter((item) => item.startsWith("PUT")).length, 1);
});

test("links work only for the exact file, name and size", async (t) => {
  const fake = await startFakeR2();
  t.after(fake.close);
  const { links } = r2Storage(fake.config);
  assert.ok(links);
  const upload = await links.upload("uploads/a/1", 5);
  assert.equal((await fetch(upload, { method: "PUT", body: "too long" })).status, 403);
  assert.equal((await fetch(upload, { method: "PUT", body: "hello" })).status, 200);
  assert.equal((await fetch(upload)).status, 403);

  const disposition = "attachment; filename*=UTF-8''Q%20%281%29.pdf";
  const download = await links.download("uploads/a/1", { contentType: "application/octet-stream", disposition });
  const response = await fetch(download);
  assert.equal(await response.text(), "hello");
  assert.equal(response.headers.get("content-disposition"), disposition);
  assert.equal((await fetch(download.replace("uploads/a/1", "uploads/a/2"))).status, 403);
  assert.equal((await fetch(download.split("?")[0])).status, 403);
});

test("wrong keys are refused without repeating them", async (t) => {
  const fake = await startFakeR2();
  t.after(fake.close);
  const storage = r2Storage({ ...fake.config, secretAccessKey: "wrong-secret" });
  await assert.rejects(storage.write("aa/bb", text("x")), (error: Error) => /403 SignatureDoesNotMatch/.test(error.message) && !/wrong-secret/.test(error.message));
});

test("storage settings must be complete", () => {
  const set = (values: Record<string, string>) => {
    for (const name of ["VERCEL", "R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]) delete process.env[name];
    Object.assign(process.env, values);
  };
  const full = { R2_ENDPOINT: "https://x.r2.cloudflarestorage.com/mail", R2_BUCKET: "mail", R2_ACCESS_KEY_ID: "a", R2_SECRET_ACCESS_KEY: "b" };
  set({});
  assert.equal(getStorageConfig(), null);
  set({ VERCEL: "1" });
  assert.throws(getStorageConfig, /not set up/);
  set({ ...full, R2_BUCKET: "" });
  assert.throws(getStorageConfig, /Missing: R2_BUCKET/);
  set({ ...full, R2_ENDPOINT: "http://x.example" });
  assert.throws(getStorageConfig, /https/);
  set(full);
  assert.equal(getStorageConfig()?.endpoint, "https://x.r2.cloudflarestorage.com");
  set({});
});

test("uploads belong to the account that made them and are limited in total", async () => {
  process.env.ATTACHMENTS_DIR = await mkdtemp(path.join(tmpdir(), "files-"));
  const storage = folderStorage();
  const [one, two] = [crypto.randomUUID(), crypto.randomUUID()];
  const item = (id: string) => ({ id, filename: "a.txt", contentType: "text/plain" });
  await storage.write(`uploads/ann/${one}`, text("mine"));
  await storage.write(`uploads/ann/${two}`, new Uint8Array(25 * 1024 * 1024));

  const [loaded] = await loadUploads("ann", [item(one)]);
  assert.equal(loaded.content.toString(), "mine");
  assert.equal((await storage.read(fileKey(loaded.file)))?.toString(), "mine");
  await assert.rejects(loadUploads("bob", [item(one)]), UploadError);
  await assert.rejects(loadUploads("ann", [item(one), item(two)]), /25 MB/);
  await removeUploads("ann", [item(one)]);
  await assert.rejects(loadUploads("ann", [item(one)]), /no longer available/);
});

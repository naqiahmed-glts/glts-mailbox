import assert from "node:assert/strict";
import test from "node:test";
import { cleanFilename, formatBytes, MAX_ATTACHMENT_COUNT, validateAttachments } from "../outgoing-attachments";
import { toResend } from "./send";

const id = "0b0e2f5c-7a44-4c39-9d53-0c6f1c2d3e4f";

test("cleanFilename removes paths and control characters", () => {
  assert.equal(cleanFilename("../../etc/passwd"), "passwd");
  assert.equal(cleanFilename("C:\\Users\\me\\report.pdf"), "report.pdf");
  assert.equal(cleanFilename("bad\u0000name.txt"), "badname.txt");
  assert.equal(cleanFilename(""), "attachment");
});

test("formatBytes", () => {
  assert.equal(formatBytes(25 * 1024 * 1024), "25 MB");
  assert.equal(formatBytes(1.5 * 1024 * 1024), "1.5 MB");
});

test("validateAttachments accepts only upload ids and safe content types", () => {
  assert.deepEqual(validateAttachments(undefined), { attachments: [] });
  for (const bad of ["../x", "", undefined, `${id}/..`]) assert.ok("error" in validateAttachments([{ id: bad }]));
  assert.ok("error" in validateAttachments(Array.from({ length: MAX_ATTACHMENT_COUNT + 1 }, () => ({ id }))));
  assert.deepEqual(validateAttachments([{ id, filename: "/a/b.txt", contentType: "text/html; charset=x<script>" }]), {
    attachments: [{ id, filename: "b.txt", contentType: "application/octet-stream" }],
  });
});

test("toResend keeps the storage reference private and refuses oversized emails", () => {
  const file = { filename: "a", contentType: "text/plain", content: Buffer.from("x"), file: "hash" };
  assert.ok(!("file" in (toResend([file]) ?? [])[0]));
  assert.equal(toResend([file])?.[0].content, "eA==");
  assert.equal(toResend([]), undefined);
  assert.throws(() => toResend([{ ...file, content: Buffer.alloc(30 * 1024 * 1024) }]), /too large/);
});

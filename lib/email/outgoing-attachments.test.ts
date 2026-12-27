import assert from "node:assert/strict";
import test from "node:test";
import { base64Bytes, cleanFilename, MAX_ATTACHMENT_BYTES, validateAttachments } from "../outgoing-attachments";

test("base64Bytes matches the decoded length", () => {
  for (const size of [0, 1, 2, 3, 10, 1000]) {
    const base64 = Buffer.alloc(size, 7).toString("base64");
    assert.equal(base64Bytes(base64), size);
  }
});

test("cleanFilename removes paths and control characters", () => {
  assert.equal(cleanFilename("../../etc/passwd"), "passwd");
  assert.equal(cleanFilename("C:\\Users\\me\\report.pdf"), "report.pdf");
  assert.equal(cleanFilename("bad\u0000name.txt"), "badname.txt");
  assert.equal(cleanFilename(""), "attachment");
});

test("validateAttachments enforces the 3 MB total", () => {
  const half = Buffer.alloc(MAX_ATTACHMENT_BYTES / 2).toString("base64");
  assert.ok("attachments" in validateAttachments([{ filename: "a", contentType: "text/plain", content: half }, { filename: "b", contentType: "text/plain", content: half }]));
  const over = validateAttachments([
    { filename: "a", contentType: "text/plain", content: half },
    { filename: "b", contentType: "text/plain", content: half },
    { filename: "c", contentType: "text/plain", content: "AA==" },
  ]);
  assert.ok("error" in over);
});

test("validateAttachments rejects non-base64 content and odd content types", () => {
  assert.ok("error" in validateAttachments([{ filename: "a", contentType: "text/plain", content: "not base64!" }]));
  const result = validateAttachments([{ filename: "a", contentType: "text/html; charset=x<script>", content: "AA==" }]);
  assert.ok("attachments" in result && result.attachments[0].contentType === "application/octet-stream");
});

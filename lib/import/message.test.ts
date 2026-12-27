import assert from "node:assert/strict";
import test from "node:test";
import { resolveInlineImages, serializeEmail, storedFiles } from "@/lib/email/queries";
import { parseMessage, storeFiles } from "./message";

const png = "iVBORw0KGgo=";
const raw = [
  'From: "Ali \\"Q\\" Khan" <Ali@Example.com>',
  "To: Team: a@x.co, Bee <b@x.co>;",
  "Subject: =?UTF-8?B?2LPZhNin2YU=?=",
  "Message-ID: <m1@example.com>",
  "Content-Type: multipart/mixed; boundary=m",
  "",
  "--m",
  "Content-Type: multipart/related; boundary=r",
  "",
  "--r",
  "Content-Type: text/html; charset=windows-1252",
  "Content-Transfer-Encoding: quoted-printable",
  "",
  '<p>caf=E9</p><img src=3D"cid:Logo%401"><img src=3D"cid:unknown">',
  "--r",
  "Content-Type: image/png; name=logo.png",
  "Content-ID: <logo@1>",
  "Content-Transfer-Encoding: base64",
  "",
  png,
  "--r--",
  "--m",
  "Content-Type: application/pdf; name=quote.pdf",
  "Content-Disposition: attachment; filename=quote.pdf",
  "Content-Transfer-Encoding: base64",
  "",
  "JVBERg==",
  "--m",
  "Content-Type: message/rfc822",
  "",
  "Subject: inner",
  "",
  "inner body",
  "--m--",
  "",
].join("\r\n");

test("names, groups, charsets and files are read correctly", async () => {
  const mail = await parseMessage(Buffer.from(raw, "latin1"));
  assert.equal(mail.fromAddress, "ali@example.com");
  assert.equal(mail.from, "Ali Q Khan <Ali@Example.com>");
  assert.deepEqual(mail.to, ["a@x.co", "Bee <b@x.co>"]);
  assert.equal(mail.subject, "سلام");
  assert.match(mail.html ?? "", /café/);

  const saved: string[] = [];
  const files = await storeFiles(mail, async (content) => {
    saved.push(Buffer.from(content).toString("base64"));
    return String(saved.length).repeat(64);
  });
  assert.deepEqual(files.attachments.map((item) => item.filename), ["quote.pdf", "message.eml"]);
  assert.deepEqual(files.inlineImages.map((item) => item.contentId), ["logo@1"]);
  assert.deepEqual(saved.slice(0, 2), [png, "JVBERg=="]);

  const inlineImages = JSON.stringify(files.inlineImages);
  const html = resolveInlineImages(mail.html, "E1", inlineImages) ?? "";
  assert.match(html, /src="\/api\/attachments\/E1\/f0"/);
  assert.match(html, /src="cid:unknown"/);

  const row = { id: "E1", attachments: JSON.stringify(files.attachments), inlineImages };
  assert.equal(storedFiles(row).length, 3);
  const shown = serializeEmail({
    ...row, to: "[]", cc: "[]", bcc: "[]", html: null, deletedAt: null, createdAt: new Date(),
  } as unknown as Parameters<typeof serializeEmail>[0]);
  assert.equal(shown.attachments[0].downloadUrl, "/api/attachments/E1/f1");
  assert.equal("file" in shown.attachments[0], false);
});

import assert from "node:assert/strict";
import test from "node:test";

import { renderShape, SHAPE_NAMES } from "./shapes";
import { CAPTCHA_TTL_MS, checkToken, createToken } from "./token";

// The key is read when signing, not at import time.
process.env.SESSION_SECRET = "test-secret-at-least-16-chars";

test("the right answer passes; others fail as 'wrong' with the nonce to use up", () => {
  const token = createToken("staff", 3);
  const ok = checkToken(token, 3, "staff");
  assert.equal(ok.ok, true);
  const wrong = checkToken(token, 1, "staff");
  assert.equal(wrong.ok, false);
  assert.ok(!wrong.ok && wrong.reason === "wrong" && wrong.nonce.length > 0);
});

test("the answer can't be read from the token", () => {
  const token = createToken("staff", 4);
  const payload = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString());
  assert.deepEqual(Object.keys(payload).sort(), ["e", "n", "p"]);
});

test("forged or tampered tokens are invalid (and never stored)", () => {
  const token = createToken("staff", 2);
  const [payload] = token.split(".");
  assert.deepEqual(checkToken(`${payload}.AAAA`, 2, "staff"), { ok: false, reason: "invalid" });
  const forged = Buffer.from(JSON.stringify({ n: "x", e: Date.now() + 9e9, p: "staff" })).toString("base64url");
  assert.deepEqual(checkToken(`${forged}.${token.split(".")[1]}`, 2, "staff"), { ok: false, reason: "invalid" });
});

test("a staff puzzle can't be used on the admin login", () => {
  const token = createToken("staff", 0);
  assert.deepEqual(checkToken(token, 0, "admin"), { ok: false, reason: "invalid" });
});

test("expired puzzles are rejected", () => {
  const issued = Date.now() - CAPTCHA_TTL_MS - 1000;
  const token = createToken("admin", 5, issued);
  assert.deepEqual(checkToken(token, 5, "admin"), { ok: false, reason: "expired" });
});

test("the same shape renders differently every time", () => {
  let seed = 1;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const name of SHAPE_NAMES) {
    assert.notEqual(renderShape(name, random), renderShape(name, random), name);
  }
});

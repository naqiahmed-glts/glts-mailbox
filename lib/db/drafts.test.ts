import assert from "node:assert/strict";
import test from "node:test";
import { isDraftId, isEmptyDraft, parseDraftInput } from "./drafts";

test("draft ids must be browser-generated UUIDs", () => {
  assert.equal(isDraftId("3f0c1b2a-9d4e-4c6b-8a7f-0e1d2c3b4a59"), true);
  for (const bad of ["", "abc", "../etc", "3F0C1B2A-9D4E-4C6B-8A7F-0E1D2C3B4A59x", 42, null]) {
    assert.equal(isDraftId(bad), false, String(bad));
  }
});

test("draft fields default to empty and must be strings within limits", () => {
  assert.deepEqual(parseDraftInput({ subject: "Hi" }), { to: "", cc: "", bcc: "", subject: "Hi", body: "" });
  assert.deepEqual(parseDraftInput(null), { to: "", cc: "", bcc: "", subject: "", body: "" });
  assert.ok("error" in parseDraftInput({ to: ["a@b.co"] }));
  assert.ok("error" in parseDraftInput({ subject: "x".repeat(999) }));
  assert.ok("error" in parseDraftInput({ body: "x".repeat(200_001) }));
});

test("whitespace-only drafts count as empty", () => {
  assert.equal(isEmptyDraft({ to: " ", cc: "", bcc: "", subject: "\n", body: "  " }), true);
  assert.equal(isEmptyDraft({ to: "", cc: "", bcc: "", subject: "", body: "Hello" }), false);
});

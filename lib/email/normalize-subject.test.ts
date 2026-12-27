import assert from "node:assert/strict";
import test from "node:test";
import { normalizeSubject } from "../threading";

test("normalizeSubject strips reply/forward prefixes and case", () => {
  assert.equal(normalizeSubject("Re: test"), "test");
  assert.equal(normalizeSubject("RE: Fwd: re:  Test  work"), "test work");
  assert.equal(normalizeSubject("Re[2]: test"), "test");
  assert.equal(normalizeSubject("AW: Angebot"), "angebot");
  assert.equal(normalizeSubject("Regarding the plan"), "regarding the plan");
});

import assert from "node:assert/strict";
import test from "node:test";
import { splitQuotedText } from "../quoted-text";

test("plain-text replies hide the 'On … wrote:' quote", () => {
  const result = splitQuotedText("Thanks!\n\nOn Wed, Oct 7, 2026 at 6:10 AM Zeeshan wrote:\n> test");
  assert.equal(result.main, "Thanks!");
  assert.equal(result.quoted, "On Wed, Oct 7, 2026 at 6:10 AM Zeeshan wrote:\n> test");
});

test("'>' inside normal text is not treated as a quote", () => {
  const text = "Use > for comparisons\nlike a > b\nthanks";
  assert.deepEqual(splitQuotedText(text), { main: text, quoted: null });
});

test("a message that is only a quote is shown in full", () => {
  const text = "> forwarded line\n> another";
  assert.deepEqual(splitQuotedText(text), { main: text, quoted: null });
});

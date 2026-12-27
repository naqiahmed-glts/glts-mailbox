import assert from "node:assert/strict";
import test from "node:test";
import { bareAddress, computeMailboxes } from "./mailboxes";

test("bareAddress strips display names and lowercases", () => {
  assert.equal(bareAddress('"Zeeshan B" <Zeeshan@glts.com.pk>'), "zeeshan@glts.com.pk");
  assert.equal(bareAddress("  sales@glts.com.pk "), "sales@glts.com.pk");
});

test("inbound mail belongs to every recipient, not the sender", () => {
  const mailboxes = computeMailboxes({
    direction: "inbound",
    from: "client@example.com",
    to: JSON.stringify(["Zeeshan <zeeshan@glts.com.pk>"]),
    cc: JSON.stringify(["sales@glts.com.pk", "zeeshan@glts.com.pk"]),
    bcc: "[]",
  });
  assert.equal(mailboxes, " zeeshan@glts.com.pk sales@glts.com.pk ");
});

test("outbound mail belongs only to the sender", () => {
  const mailboxes = computeMailboxes({
    direction: "outbound",
    from: "Zeeshan <zeeshan@glts.com.pk>",
    to: JSON.stringify(["sales@glts.com.pk"]),
    cc: "[]",
    bcc: "[]",
  });
  assert.equal(mailboxes, " zeeshan@glts.com.pk ");
});

test("mailbox tokens can't partially match another address", () => {
  const mailboxes = computeMailboxes({
    direction: "inbound",
    from: "x@example.com",
    to: JSON.stringify(["mzeeshan@glts.com.pk"]),
    cc: "[]",
    bcc: "[]",
  });
  assert.equal(mailboxes.includes(" zeeshan@glts.com.pk "), false);
});

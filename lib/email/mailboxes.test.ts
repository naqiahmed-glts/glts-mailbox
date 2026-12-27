import assert from "node:assert/strict";
import test from "node:test";
import { bareAddress, computeMailboxes } from "./mailboxes";

test("bareAddress strips display names and lowercases", () => {
  assert.equal(bareAddress('"Zeeshan B" <Zeeshan@GeekBridge.co>'), "zeeshan@geekbridge.co");
  assert.equal(bareAddress("  sales@geekbridge.co "), "sales@geekbridge.co");
});

test("inbound mail belongs to every recipient, not the sender", () => {
  const mailboxes = computeMailboxes({
    direction: "inbound",
    from: "client@example.com",
    to: JSON.stringify(["Zeeshan <zeeshan@geekbridge.co>"]),
    cc: JSON.stringify(["sales@geekbridge.co", "zeeshan@geekbridge.co"]),
    bcc: "[]",
  });
  assert.equal(mailboxes, " zeeshan@geekbridge.co sales@geekbridge.co ");
});

test("outbound mail belongs only to the sender", () => {
  const mailboxes = computeMailboxes({
    direction: "outbound",
    from: "Zeeshan <zeeshan@geekbridge.co>",
    to: JSON.stringify(["sales@geekbridge.co"]),
    cc: "[]",
    bcc: "[]",
  });
  assert.equal(mailboxes, " zeeshan@geekbridge.co ");
});

test("mailbox tokens can't partially match another address", () => {
  const mailboxes = computeMailboxes({
    direction: "inbound",
    from: "x@example.com",
    to: JSON.stringify(["mzeeshan@geekbridge.co"]),
    cc: "[]",
    bcc: "[]",
  });
  assert.equal(mailboxes.includes(" zeeshan@geekbridge.co "), false);
});

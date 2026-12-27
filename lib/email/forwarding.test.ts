import assert from "node:assert/strict";
import test from "node:test";
import { ForwardingError, validateForwardAddress } from "./forwarding";

test("forwarding addresses are normalised", () => {
  assert.equal(validateForwardAddress("  Zeeshan.Personal@Gmail.COM "), "zeeshan.personal@gmail.com");
});

test("internal and malformed addresses are refused", () => {
  process.env.MAILBOX_DOMAIN = "geekbridge.co";
  for (const bad of ["ali@geekbridge.co", "ali@mail.geekbridge.co", "not-an-email", "a@b", "x <x@y.com>", "a,b@c.com"]) {
    assert.throws(() => validateForwardAddress(bad), ForwardingError, bad);
  }
});

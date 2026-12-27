import assert from "node:assert/strict";
import test from "node:test";
import { parseSender, senderLabel } from "../utils";

test("parseSender splits display name and address", () => {
  assert.deepEqual(parseSender("Zeeshan Bari <zeeshandotbari@gmail.com>"), {
    name: "Zeeshan Bari",
    address: "zeeshandotbari@gmail.com",
  });
  assert.deepEqual(parseSender('"Bari, Zeeshan" <z@glts.com.pk>'), { name: "Bari, Zeeshan", address: "z@glts.com.pk" });
  assert.deepEqual(parseSender("z@glts.com.pk"), { name: null, address: "z@glts.com.pk" });
  assert.deepEqual(parseSender("<z@glts.com.pk>"), { name: null, address: "z@glts.com.pk" });
});

test("senderLabel prefers the name, else the part before @", () => {
  assert.equal(senderLabel("Zeeshan Bari <zeeshandotbari@gmail.com>"), "Zeeshan Bari");
  assert.equal(senderLabel("zeeshandotbari@gmail.com"), "zeeshandotbari");
});

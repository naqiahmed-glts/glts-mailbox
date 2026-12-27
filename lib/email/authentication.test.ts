import assert from "node:assert/strict";
import test from "node:test";
import { getInboundAuthenticationVerdict } from "./authentication.ts";

const protectedDomains = ["glts.com.pk"];

test("filters an own-domain sender when SES reports a DMARC failure", () => {
  const verdict = getInboundAuthenticationVerdict({
    from: '"AT&T My Account" <facilities@glts.com.pk>',
    headers: {
      "authentication-results":
        "amazonses.com; spf=none; dmarc=fail header.from=glts.com.pk;",
    },
    protectedDomains,
  });

  assert.deepEqual(verdict, {
    filter: true,
    domain: "glts.com.pk",
    dmarc: "fail",
  });
});

test("filters an own-domain sender when authoritative authentication is missing", () => {
  const verdict = getInboundAuthenticationVerdict({
    from: "billing@glts.com.pk",
    headers: {},
    protectedDomains,
  });

  assert.deepEqual(verdict, {
    filter: true,
    domain: "glts.com.pk",
    dmarc: "missing",
  });
});

test("accepts an own-domain sender with an aligned SES DMARC pass", () => {
  const verdict = getInboundAuthenticationVerdict({
    from: "Naqi <hello@glts.com.pk>",
    headers: {
      "authentication-results":
        "amazonses.com; spf=pass; dkim=pass; dmarc=pass header.from=glts.com.pk;",
    },
    protectedDomains,
  });

  assert.deepEqual(verdict, { filter: false });
});

test("filters a DMARC pass that is aligned to a different domain", () => {
  const verdict = getInboundAuthenticationVerdict({
    from: "hello@glts.com.pk",
    headers: {
      "authentication-results":
        "amazonses.com; dmarc=pass header.from=attacker.example;",
    },
    protectedDomains,
  });

  assert.deepEqual(verdict, {
    filter: true,
    domain: "glts.com.pk",
    dmarc: "misaligned",
  });
});

test("ignores results that don't start with the receiving server's name", () => {
  const verdict = getInboundAuthenticationVerdict({
    from: "hello@glts.com.pk",
    headers: {
      "authentication-results":
        "attacker.example; dmarc=pass header.from=glts.com.pk; amazonses.com; dmarc=pass header.from=glts.com.pk;",
    },
    protectedDomains,
  });

  assert.deepEqual(verdict, {
    filter: true,
    domain: "glts.com.pk",
    dmarc: "missing",
  });
});

// Header values below have the form Resend returned for real test emails.
const receivedFrom = (value: string) =>
  getInboundAuthenticationVerdict({
    from: "info@glts.com.pk",
    headers: { "authentication-results": value },
    protectedDomains,
  });

test("accepts own-domain mail that Resend's receiving server passed", () => {
  const results =
    "spf=pass smtp.mailfrom=1-000000@rsend.glts.com.pk; dkim=pass header.d=glts.com.pk header.i=@glts.com.pk; " +
    "dkim=pass header.d=amazonses.com header.i=@amazonses.com; dmarc=pass header.from=glts.com.pk";
  assert.deepEqual(receivedFrom(`receive.forge.rmta.net; ${results}`), { filter: false });
  assert.deepEqual(receivedFrom(`receive-apne1.forge.rmta.net; ${results}`), { filter: false });
  // Not dependent on the mail having been sent through Amazon.
  assert.deepEqual(receivedFrom("receive.forge.rmta.net; dkim=pass header.d=glts.com.pk; dmarc=pass header.from=glts.com.pk"), {
    filter: false,
  });
});

test("filters a fake that carries its own forged result", () => {
  const real =
    "receive.forge.rmta.net; spf=none smtp.mailfrom=test@attacker.example; dkim=none; dmarc=fail (p=none) header.from=glts.com.pk";
  const fail = { filter: true, domain: "glts.com.pk", dmarc: "fail" };
  assert.deepEqual(receivedFrom(real), fail);
  for (const server of ["amazonses.com", "receive.forge.rmta.net"]) {
    const forged = `${server}; spf=pass; dmarc=pass header.from=glts.com.pk;`;
    assert.deepEqual(receivedFrom(JSON.stringify([real, forged])), fail);
  }
});

test("filters when sender-chosen text imitates a result, or the header is unreadable", () => {
  const imitation =
    "receive.forge.rmta.net; spf=none smtp.mailfrom=x; dmarc=pass header.from=glts.com.pk; @attacker.example; dmarc=fail header.from=glts.com.pk";
  assert.deepEqual(receivedFrom(imitation), { filter: true, domain: "glts.com.pk", dmarc: "fail" });
  for (const value of ["[broken", "[]", "[1]", "receive.forge.rmta.net.attacker.example; dmarc=pass header.from=glts.com.pk"]) {
    assert.deepEqual(receivedFrom(value), { filter: true, domain: "glts.com.pk", dmarc: "missing" });
  }
});

test("does not filter external senders based on their DMARC result", () => {
  const verdict = getInboundAuthenticationVerdict({
    from: "sender@example.com",
    headers: {
      "authentication-results":
        "amazonses.com; dmarc=fail header.from=example.com;",
    },
    protectedDomains,
  });

  assert.deepEqual(verdict, { filter: false });
});

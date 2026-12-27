import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { getMailboxDomain } from "@/lib/db/accounts";
import { accounts, emails, type Account } from "@/lib/db/schema";
import { getResend } from "@/lib/resend";
import { escapeHtml } from "@/lib/signature-templates";
import { parseSender, senderLabel } from "@/lib/utils";
import { cidKey } from "./queries";
import { originalAttachments, toResend } from "./send";

// Per-mailbox forwarding of new mail to an outside address the user confirmed
// with a 6-digit code (like Gmail). The forward is built from the stored copy:
// original subject, body and attachments, with Reply-To set to the original
// sender so replying from the other inbox answers them directly.

const CODE_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
/** Only mail this fresh is forwarded, so a Sync of old mail never floods the inbox. */
const FORWARD_WINDOW_MS = 60 * 60 * 1000;

export class ForwardingError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

function codeHash(accountId: string, address: string, code: string): string {
  const base = process.env.SESSION_SECRET;
  if (!base || base.length < 16) throw new Error("SESSION_SECRET must be at least 16 characters");
  const key = createHmac("sha256", base).update("forward-code-v1").digest();
  return createHmac("sha256", key).update(`${accountId}:${address}:${code}`).digest("hex");
}

/** Normalises and checks a forwarding address; throws ForwardingError if unusable. */
export function validateForwardAddress(input: string): string {
  const address = input.trim().toLowerCase();
  if (address.length > 254 || !/^[^\s@<>"',;]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(address)) {
    throw new ForwardingError("Enter a valid email address");
  }
  // Forwarding inside the company could loop between two mailboxes forever.
  const domain = address.split("@")[1];
  const own = getMailboxDomain();
  if (domain === own || domain.endsWith(`.${own}`)) {
    throw new ForwardingError(`Forwarding to another @${own} address isn't allowed`);
  }
  return address;
}

/** Starts (or restarts) confirming an address: stores a hashed code and emails it. */
export async function requestForwardingCode(account: Account, input: string, now = new Date()): Promise<string> {
  const address = validateForwardAddress(input);
  if (account.forwardTo === address) throw new ForwardingError("Mail is already being forwarded to that address");
  if (
    account.forwardPending === address &&
    account.forwardCodeSentAt &&
    now.getTime() - account.forwardCodeSentAt.getTime() < RESEND_COOLDOWN_MS
  ) {
    throw new ForwardingError("A code was just sent. Wait a minute before asking for another.", 429);
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await db
    .update(accounts)
    .set({
      forwardPending: address,
      forwardCodeHash: codeHash(account.id, address, code),
      forwardCodeExpiresAt: new Date(now.getTime() + CODE_TTL_MS),
      forwardCodeSentAt: now,
      forwardCodeAttempts: 0,
      updatedAt: now,
    })
    .where(eq(accounts.id, account.id));

  const from = account.fromName ? `${account.fromName} <${account.email}>` : account.email;
  const { error } = await getResend().emails.send({
    from,
    to: address,
    subject: "Your GLTS Mail forwarding code",
    html: `<div style="font-family:Arial,Helvetica,sans-serif;color:#0B2130;font-size:14px;line-height:1.6;">
  <p>Someone asked to forward mail from <strong>${escapeHtml(account.email)}</strong> to this address.</p>
  <p>Your confirmation code is:</p>
  <p style="font-size:28px;font-weight:bold;letter-spacing:6px;margin:8px 0 16px;">${code}</p>
  <p style="color:#64738A;">It expires in 15 minutes. If you didn't expect this, ignore this email and nothing will be forwarded.</p>
</div>`,
    text: `Someone asked to forward mail from ${account.email} to this address.\n\nYour confirmation code is: ${code}\n\nIt expires in 15 minutes. If you didn't expect this, ignore this email and nothing will be forwarded.`,
  });

  if (error) {
    await clearPending(account.id);
    throw new ForwardingError("Couldn't send the code to that address. Check it and try again.", 502);
  }
  return address;
}

async function clearPending(accountId: string) {
  await db
    .update(accounts)
    .set({
      forwardPending: null,
      forwardCodeHash: null,
      forwardCodeExpiresAt: null,
      forwardCodeSentAt: null,
      forwardCodeAttempts: 0,
    })
    .where(eq(accounts.id, accountId));
}

/** Checks the code; on success the pending address becomes the forwarding address. */
export async function confirmForwardingCode(account: Account, input: string, now = new Date()): Promise<string> {
  const code = input.replace(/\D/g, "");
  const pending = account.forwardPending;
  if (!pending || !account.forwardCodeHash || !account.forwardCodeExpiresAt) {
    throw new ForwardingError("There's no code waiting. Send a new one.");
  }
  if (account.forwardCodeExpiresAt < now) {
    await clearPending(account.id);
    throw new ForwardingError("That code has expired. Send a new one.");
  }

  const expected = Buffer.from(account.forwardCodeHash, "hex");
  const actual = Buffer.from(codeHash(account.id, pending, code), "hex");
  if (code.length !== 6 || !timingSafeEqual(expected, actual)) {
    const [row] = await db
      .update(accounts)
      .set({ forwardCodeAttempts: sql`${accounts.forwardCodeAttempts} + 1` })
      .where(eq(accounts.id, account.id))
      .returning({ attempts: accounts.forwardCodeAttempts });
    const remaining = MAX_CODE_ATTEMPTS - (row?.attempts ?? MAX_CODE_ATTEMPTS);
    if (remaining <= 0) {
      await clearPending(account.id);
      throw new ForwardingError("Too many incorrect codes. Send a new one.");
    }
    throw new ForwardingError(`That code isn't right. ${remaining} ${remaining === 1 ? "try" : "tries"} left.`);
  }

  await db
    .update(accounts)
    .set({
      forwardTo: pending,
      forwardPending: null,
      forwardCodeHash: null,
      forwardCodeExpiresAt: null,
      forwardCodeSentAt: null,
      forwardCodeAttempts: 0,
      updatedAt: now,
    })
    .where(eq(accounts.id, account.id));
  return pending;
}

/** Turns forwarding off and cancels any pending confirmation. Returns the old address. */
export async function disableForwarding(account: Account): Promise<string | null> {
  await db
    .update(accounts)
    .set({
      forwardTo: null,
      forwardPending: null,
      forwardCodeHash: null,
      forwardCodeExpiresAt: null,
      forwardCodeSentAt: null,
      forwardCodeAttempts: 0,
      updatedAt: new Date(),
    })
    .where(eq(accounts.id, account.id));
  return account.forwardTo;
}

/**
 * Forwards a just-received email to the forwarding address of each recipient
 * mailbox that has one. Claims the email first so webhook retries can't forward
 * it twice; if Resend fails, the claim is released so the retry tries again.
 */
export async function forwardNewEmail(emailId: string, now = new Date()): Promise<number> {
  const email = await db.query.emails.findFirst({ where: eq(emails.id, emailId) });
  if (
    !email ||
    email.direction !== "inbound" ||
    email.deletedAt || // filtered (e.g. spoofed) mail is never forwarded
    email.forwardedAt ||
    now.getTime() - email.createdAt.getTime() > FORWARD_WINDOW_MS
  ) {
    return 0;
  }

  const owners = (email.mailboxes ?? "").trim().split(/\s+/).filter(Boolean);
  if (owners.length === 0) return 0;
  const targets = await db
    .select()
    .from(accounts)
    .where(and(inArray(accounts.email, owners), eq(accounts.isActive, true), isNotNull(accounts.forwardTo)));
  if (targets.length === 0) return 0;

  const [claimed] = await db
    .update(emails)
    .set({ forwardedAt: now })
    .where(and(eq(emails.id, email.id), isNull(emails.forwardedAt)))
    .returning({ id: emails.id });
  if (!claimed) return 0;

  try {
    const attachments = await originalAttachments(email, undefined);
    // The images are attached under their normalized ids.
    const html = email.html?.replace(/(["'(]\s*cid:)([^"')\s>]+)/gi, (_match, before: string, id: string) => before + cidKey(id));
    const sender = parseSender(email.from);
    // Display name only; mail must come from our own domain (SPF/DMARC).
    const fromName = `${senderLabel(email.from).replace(/["<>\\]/g, "")} via GLTS`;
    const banner = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#64738A;border-bottom:1px solid #E5EAF0;padding:0 0 8px;margin:0 0 12px;">Forwarded from ${escapeHtml(owners.join(", "))} &middot; Originally from ${escapeHtml(email.from)}</div>`;

    for (const account of targets) {
      const { error } = await getResend().emails.send(
        {
          from: `"${fromName}" <${account.email}>`,
          to: account.forwardTo as string,
          replyTo: sender.address,
          subject: email.subject || "(no subject)",
          html: `${banner}${html ?? (email.text ? `<pre style="white-space:pre-wrap;font-family:inherit;">${escapeHtml(email.text)}</pre>` : "")}`,
          text: email.text ? `Forwarded from ${account.email} · Originally from ${email.from}\n\n${email.text}` : undefined,
          attachments: toResend(attachments),
        },
        // Same key on a retry, so Resend never delivers the same forward twice.
        { idempotencyKey: `forward/${email.id}/${account.id}` },
      );
      if (error) throw new Error(`Forward to ${account.forwardTo} failed: ${error.message}`);
    }
  } catch (error) {
    await db.update(emails).set({ forwardedAt: null }).where(eq(emails.id, email.id));
    throw error;
  }
  return targets.length;
}

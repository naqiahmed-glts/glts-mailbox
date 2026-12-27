import { index, integer, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";

export type EmailDirection = "inbound" | "outbound";

export type EmailAttachment = {
  id: string;
  filename: string | null;
  contentType: string;
  downloadUrl?: string;
  /** Imported mail: reference to the stored file (lib/email/attachment-store.ts). */
  file?: string;
  /** Imported inline images: the id the HTML uses in "cid:…". */
  contentId?: string;
};

export const emails = sqliteTable("emails", {
  id: text("id").primaryKey(),
  resendId: text("resend_id").notNull().unique(),
  direction: text("direction").notNull().$type<EmailDirection>(),
  threadId: text("thread_id").notNull(),
  messageId: text("message_id").notNull(),
  inReplyTo: text("in_reply_to"),
  references: text("references"),
  from: text("from").notNull(),
  to: text("to").notNull(),
  cc: text("cc").notNull().default("[]"),
  bcc: text("bcc").notNull().default("[]"),
  subject: text("subject").notNull(),
  html: text("html"),
  text: text("text"),
  snippet: text("snippet").notNull().default(""),
  attachments: text("attachments").notNull().default("[]"),
  // Imported mail: images shown inside the HTML, kept apart from real attachments.
  inlineImages: text("inline_images"),
  // Status until a mailbox acts on the email; after that email_states applies.
  isRead: integer("is_read", { mode: "boolean" }).notNull().default(false),
  isStarred: integer("is_starred", { mode: "boolean" }).notNull().default(false),
  isArchived: integer("is_archived", { mode: "boolean" }).notNull().default(false),
  deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  // Space-delimited owner addresses (" a@x.co b@x.co "): recipients for inbound,
  // the sender for outbound. See lib/email/mailboxes.ts.
  mailboxes: text("mailboxes"),
  // Set when this email was forwarded, so webhook retries never forward twice.
  forwardedAt: integer("forwarded_at", { mode: "timestamp_ms" }),
}, (table) => [
  index("emails_thread_id_idx").on(table.threadId),
  index("emails_message_id_idx").on(table.messageId),
]);

// Each mailbox's own status for an email. See lib/email/state.ts.
export const emailStates = sqliteTable(
  "email_states",
  {
    emailId: text("email_id").notNull(),
    mailbox: text("mailbox").notNull(),
    isRead: integer("is_read", { mode: "boolean" }).notNull(),
    isStarred: integer("is_starred", { mode: "boolean" }).notNull(),
    isArchived: integer("is_archived", { mode: "boolean" }).notNull(),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
  },
  (table) => [primaryKey({ columns: [table.mailbox, table.emailId] })],
);

export const accounts = sqliteTable("accounts", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  fromName: text("from_name").notNull().default(""),
  signatureHtml: text("signature_html").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  // Bumped on password change / deactivation to invalidate existing sessions.
  sessionVersion: integer("session_version").notNull().default(1),
  // Wrong current-password attempts on the change-password form (see /api/account/password).
  failedPasswordAttempts: integer("failed_password_attempts").notNull().default(0),
  // Forwarding (lib/email/forwarding.ts): the confirmed address new mail is
  // forwarded to, and a pending address waiting for its 6-digit code.
  forwardTo: text("forward_to"),
  forwardPending: text("forward_pending"),
  forwardCodeHash: text("forward_code_hash"),
  forwardCodeExpiresAt: integer("forward_code_expires_at", { mode: "timestamp_ms" }),
  forwardCodeSentAt: integer("forward_code_sent_at", { mode: "timestamp_ms" }),
  forwardCodeAttempts: integer("forward_code_attempts").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

// Single row (id "admin") holding the one admin session that's currently allowed.
// Signing in replaces it, which signs out the admin everywhere else.
export const adminState = sqliteTable("admin_state", {
  id: text("id").primaryKey(),
  sessionId: text("session_id"),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  // Login lockout (see lib/db/admin-state.ts): wrong attempts since the last lock,
  // when the current lock ends, and whether a first lock has already happened.
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
  lockLevel: integer("lock_level").notNull().default(0),
});

// Append-only record of admin actions and admin sign-in events. Nothing in the
// app updates or deletes rows. See lib/db/audit.ts.
export const auditLog = sqliteTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    action: text("action").notNull().$type<AuditAction>(),
    /** The account affected, e.g. "zeeshan@glts.com.pk". */
    target: text("target"),
    ip: text("ip"),
    userAgent: text("user_agent"),
  },
  (table) => [index("audit_log_created_at_idx").on(table.createdAt)],
);

export type AuditAction =
  | "admin.login"
  | "admin.login_failed"
  | "admin.locked"
  | "admin.logout"
  | "account.created"
  | "account.deleted"
  | "account.password_reset"
  | "account.activated"
  | "account.deactivated"
  | "forwarding.enabled"
  | "forwarding.disabled";

// Captcha challenges already answered (right or wrong), so each works only once.
// Rows past expires_at are useless and get cleaned up. See lib/captcha/index.ts.
export const captchaUses = sqliteTable(
  "captcha_uses",
  {
    nonce: text("nonce").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("captcha_uses_expires_at_idx").on(table.expiresAt)],
);

// Unsent messages from the compose window, autosaved as the user types. Private
// to the account that wrote them; deleted when sent, discarded or the account
// is deleted. Recipients are kept exactly as typed. See lib/db/drafts.ts.
export const drafts = sqliteTable(
  "drafts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    to: text("to").notNull().default(""),
    cc: text("cc").notNull().default(""),
    bcc: text("bcc").notNull().default(""),
    subject: text("subject").notNull().default(""),
    body: text("body").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("drafts_account_updated_idx").on(table.accountId, table.updatedAt)],
);

// Legacy single-user settings; no longer read by the app. Kept so `db:push --force`
// doesn't drop existing data.
export const settings = sqliteTable("settings", {
  id: text("id").primaryKey(),
  fromName: text("from_name").notNull().default(""),
  fromEmail: text("from_email").notNull().default(""),
  signatureHtml: text("signature_html").notNull().default(""),
});

export const bookingWelcomeEmails = sqliteTable("booking_welcome_emails", {
  bookingUid: text("booking_uid").primaryKey(),
  status: text("status").notNull().$type<"pending" | "sent" | "uncertain">(),
  bodyText: text("body_text"),
  claimedAt: integer("claimed_at", { mode: "timestamp_ms" }).notNull(),
  sendAttemptAt: integer("send_attempt_at", { mode: "timestamp_ms" }),
  resendId: text("resend_id"),
});

export type Email = typeof emails.$inferSelect;
export type NewEmail = typeof emails.$inferInsert;
export type Account = typeof accounts.$inferSelect;
export type AuditEntry = typeof auditLog.$inferSelect;
export type Draft = typeof drafts.$inferSelect;

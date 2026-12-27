export type EmailAttachment = {
  id: string;
  filename: string | null;
  contentType: string;
  downloadUrl?: string;
};

export type Email = {
  id: string;
  resendId: string;
  direction: "inbound" | "outbound";
  threadId: string;
  messageId: string;
  inReplyTo: string | null;
  references: string | null;
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  html: string | null;
  text: string | null;
  snippet: string;
  attachments: EmailAttachment[];
  isRead: boolean;
  isStarred: boolean;
  isArchived: boolean;
  deletedAt: string | null;
  createdAt: string;
};

export type InboxView = "inbox" | "sent" | "drafts" | "starred" | "archived" | "trash";

/** An unsent message saved from the compose window. Recipients are as typed. */
export type Draft = {
  id: string;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  body: string;
  updatedAt: string;
};

export type ThreadSummary = {
  threadId: string;
  id: string;
  subject: string;
  from: string;
  to: string[];
  snippet: string;
  createdAt: string;
  isRead: boolean;
  isStarred: boolean;
  isArchived: boolean;
  hasAttachments: boolean;
  unreadCount: number;
  messageCount: number;
  direction: "inbound" | "outbound";
};

export type EmailAction =
  | "archive"
  | "unarchive"
  | "trash"
  /** Undo the latest "trash" of a conversation. */
  | "restore"
  /** Bring back everything deleted in a conversation (the Trash view's Restore). */
  | "untrash"
  | "star"
  | "unstar"
  | "read"
  | "unread";

export type Settings = {
  id: string;
  fromName: string;
  fromEmail: string;
  signatureHtml: string;
  /** Confirmed forwarding address (read-only here; changed via /api/account/forwarding). */
  forwardTo?: string | null;
  forwardPending?: string | null;
};

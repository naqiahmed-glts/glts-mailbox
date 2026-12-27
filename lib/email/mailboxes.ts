import { sql, type SQL } from "drizzle-orm";
import { emails, type EmailDirection } from "@/lib/db/schema";
import { parseJsonArray } from "@/lib/utils";

/** Extract the bare, lowercased address from "Name <a@b.co>" or "a@b.co". */
export function bareAddress(value: string): string {
  const match = value.match(/<([^>]+)>/);
  return (match ? match[1] : value).trim().toLowerCase();
}

/**
 * Which mailboxes own a stored email: everyone it was delivered to for inbound
 * mail, only the sender for outbound mail. Stored space-delimited with leading
 * and trailing spaces so a whole-token match is a simple substring search.
 */
export function computeMailboxes(email: {
  direction: EmailDirection;
  from: string;
  to: string;
  cc: string;
  bcc: string;
}): string {
  const addresses =
    email.direction === "outbound"
      ? [email.from]
      : [...parseJsonArray(email.to), ...parseJsonArray(email.cc), ...parseJsonArray(email.bcc)];
  const unique = [...new Set(addresses.map(bareAddress).filter(Boolean))];
  return ` ${unique.join(" ")} `;
}

/** WHERE clause limiting rows to one mailbox. Uses instr() so `_`/`%` in addresses aren't wildcards. */
export function inMailbox(address: string): SQL {
  return sql`instr(${emails.mailboxes}, ${` ${address.toLowerCase()} `}) > 0`;
}

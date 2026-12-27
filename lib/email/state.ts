import { and, eq, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db";
import { emails, emailStates } from "@/lib/db/schema";
import type { EmailAction } from "@/lib/types";
import { inMailbox } from "./mailboxes";

/**
 * Read, starred, archived and deleted are kept per mailbox: one email can sit in
 * several inboxes, and what one person does with it must not change the others'.
 * Until someone acts on an email there is no row in email_states, and the values
 * on the email itself apply.
 */
type EmailRow = typeof emails.$inferSelect;
type StateRow = typeof emailStates.$inferSelect;

/** Join condition for one mailbox's status. Use with leftJoin(emailStates, …). */
export function stateOf(mailbox: string): SQL | undefined {
  return and(eq(emailStates.emailId, emails.id), eq(emailStates.mailbox, mailbox.toLowerCase()));
}

/** One mailbox's status as SQL, for WHERE clauses on a query joined with stateOf(). */
export const mailboxStatus = {
  isRead: sql`coalesce(${emailStates.isRead}, ${emails.isRead})`,
  isStarred: sql`coalesce(${emailStates.isStarred}, ${emails.isStarred})`,
  isArchived: sql`coalesce(${emailStates.isArchived}, ${emails.isArchived})`,
  deletedAt: sql`case when ${emailStates.emailId} is null then ${emails.deletedAt} else ${emailStates.deletedAt} end`,
};

/** The email as one mailbox sees it. */
export function withState<T extends Pick<EmailRow, "isRead" | "isStarred" | "isArchived" | "deletedAt">>(
  email: T,
  state: StateRow | null,
): T {
  if (!state) return email;
  const { isRead, isStarred, isArchived, deletedAt } = state;
  return { ...email, isRead, isStarred, isArchived, deletedAt };
}

/** Emails this mailbox has deleted, as a condition on a query that doesn't join its status. */
function isDeletedFor(owner: string): SQL {
  const own = sql`from email_states s where s.email_id = ${emails.id} and s.mailbox = ${owner}`;
  return sql`(case when exists (select 1 ${own}) then (select s.deleted_at ${own}) else ${emails.deletedAt} end) is not null`;
}

/** Apply an action to the emails matched by `where`, for one mailbox only. */
async function updateState(where: SQL, action: EmailAction, mailbox: string, now = new Date()) {
  const owner = mailbox.toLowerCase();
  const scope = sql`${where} and ${inMailbox(owner)}`;

  if (action === "restore") {
    // Undo the last deletion only; messages deleted earlier in the same thread stay deleted.
    await db.run(sql`
      update email_states set deleted_at = null, is_archived = 0
      where mailbox = ${owner} and deleted_at is not null
        and email_id in (select ${emails.id} from ${emails} where ${scope})
        and deleted_at = (
          select max(s.deleted_at) from email_states s
          join emails e on e.id = s.email_id
          where s.mailbox = ${owner}
            and e.thread_id = (select thread_id from emails where id = email_states.email_id)
        )`);
    return;
  }

  if (action === "untrash") {
    await db.run(sql`
      insert into email_states (email_id, mailbox, is_read, is_starred, is_archived, deleted_at)
      select ${emails.id}, ${owner}, ${emails.isRead}, ${emails.isStarred}, 0, null
      from ${emails} where ${scope} and ${isDeletedFor(owner)}
      on conflict (mailbox, email_id) do update set deleted_at = null, is_archived = 0`);
    return;
  }

  const [column, value] = {
    read: ["is_read", sql`1`],
    unread: ["is_read", sql`0`],
    star: ["is_starred", sql`1`],
    unstar: ["is_starred", sql`0`],
    archive: ["is_archived", sql`1`],
    unarchive: ["is_archived", sql`0`],
    trash: ["deleted_at", sql`coalesce(${emails.deletedAt}, ${now.getTime()})`],
  }[action] as [string, SQL];
  const pick = (name: string, fallback: SQL) => (name === column ? value : fallback);
  const target = sql.raw(column);

  await db.run(sql`
    insert into email_states (email_id, mailbox, is_read, is_starred, is_archived, deleted_at)
    select ${emails.id}, ${owner},
      ${pick("is_read", sql`${emails.isRead}`)},
      ${pick("is_starred", sql`${emails.isStarred}`)},
      ${pick("is_archived", sql`${emails.isArchived}`)},
      ${pick("deleted_at", sql`${emails.deletedAt}`)}
    from ${emails} where ${scope}
    on conflict (mailbox, email_id) do update set ${target} = ${
      action === "trash" ? sql`coalesce(email_states.deleted_at, excluded.deleted_at)` : sql`excluded.${target}`
    }`);
}

export function updateThreadState(threadIds: string[], action: EmailAction, mailbox: string, now?: Date) {
  const list = sql.join(threadIds.map((id) => sql`${id}`), sql`, `);
  return updateState(sql`${emails.threadId} in (${list})`, action, mailbox, now);
}

/** Like updateThreadState, but only for the messages of the conversation that are in Trash. */
export function updateTrashedState(threadId: string, action: EmailAction, mailbox: string) {
  return updateState(sql`${emails.threadId} = ${threadId} and ${isDeletedFor(mailbox.toLowerCase())}`, action, mailbox);
}

export function markEmailRead(emailId: string, mailbox: string) {
  return updateState(sql`${emails.id} = ${emailId}`, "read", mailbox);
}

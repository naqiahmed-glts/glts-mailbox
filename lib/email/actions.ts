import type { EmailAction } from "@/lib/types";
import { updateThreadState } from "./state";

export async function applyThreadAction(threadIds: string[], action: EmailAction, mailbox: string) {
  if (threadIds.length === 0) return { updated: 0 };
  const uniqueIds = [...new Set(threadIds)];
  await updateThreadState(uniqueIds, action, mailbox);
  return { updated: uniqueIds.length };
}

import type { ConversationInsert } from "@/lib/conversation-inserts";

const NO_INSERTS: readonly ConversationInsert[] = [];

export function useConversationInserts(_sessionId: string): readonly ConversationInsert[] {
  return NO_INSERTS;
}

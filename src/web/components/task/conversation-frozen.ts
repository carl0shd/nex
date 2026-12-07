import { createContext, use } from "react";
import { useClock } from "@/hooks/use-clock";

export const ConversationFrozen = createContext(false);

export function useConversationClock(interval: number | null): number {
  const frozen = interval !== null && use(ConversationFrozen);
  return useClock(frozen ? null : interval);
}

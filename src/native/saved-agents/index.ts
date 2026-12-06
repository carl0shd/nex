import { initChildren } from "@native/saved-agents/children";
import { initInbox } from "@native/saved-agents/inbox";
import { initScheduler } from "@native/saved-agents/scheduler";
import { registerAgentTools } from "@native/saved-agents/tools";

export function initSavedAgents(): void {
  initInbox();
  initChildren();
  registerAgentTools();
  initScheduler();
}

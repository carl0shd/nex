import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import { clearAgentRunFiles, onAgentStopped } from "@native/agents/agent-runner";
import { nexNote } from "@native/agents/nex-note";
import { registerSpawnSource } from "@native/agents/spawn-plan";
import { initBackground } from "@native/main/background";
import { initMemory } from "@native/memory";
import { initMobile } from "@native/mobile";
import { initNexMcp } from "@native/nex-mcp";
import { initSavedAgents } from "@native/saved-agents";
import { savedAgentSpawn } from "@native/saved-agents/spawn";

const workspaceNames = new Map<string, string>();

function workspaceNameFor(sessionId: string, workspaceId: string): string | undefined {
  const known = workspaceNames.get(sessionId);
  if (known !== undefined) return known;
  const name = workspaceRepo.getById(workspaceId)?.name;
  if (name !== undefined) workspaceNames.set(sessionId, name);
  return name;
}

export function startServices(): void {
  clearAgentRunFiles();
  onAgentStopped((sessionId, reason) => {
    if (reason === "closed") workspaceNames.delete(sessionId);
  });
  registerSpawnSource("nex", (context) => ({
    note: nexNote(context, workspaceNameFor(context.session.id, context.workspaceId)),
  }));
  registerSpawnSource("chat", ({ session, codeProject }) =>
    session.kind === "chat" && codeProject
      ? {
          addDirs: [codeProject.path],
          env: { CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD: "1" },
        }
      : null,
  );
  registerSpawnSource("agent", savedAgentSpawn);
  initNexMcp();
  initMobile();
  initMemory();
  initSavedAgents();
  initBackground();
}

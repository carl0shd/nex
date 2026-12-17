import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import { clearAgentRunFiles, onAgentStopped } from "@native/agents/agent-runner";
import { nexNote } from "@native/agents/nex-note";
import { mainCheckoutFence } from "@native/agents/checkout-guard";
import { projectServersFor } from "@native/agents/shared-mcp";
import {
  registerSpawnSource,
  type SpawnContext,
  type SpawnContribution,
} from "@native/agents/spawn-plan";
import { initBranchMoves } from "@native/chats/branch-move";
import { branchable, wasConversation } from "@native/chats/branchable";
import { chatDir } from "@native/chats/paths";
import { initBranchSetup } from "@native/chats/start-branch";
import { initBackground } from "@native/main/background";
import { initMemory } from "@native/memory";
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

function chatSpawn({ session, codeProject, account }: SpawnContext): SpawnContribution | null {
  if (!codeProject) return null;
  if (wasConversation(session)) return { addDirs: [chatDir(codeProject.id, session.id)] };
  if (session.kind !== "chat") return null;
  const contribution: SpawnContribution = {
    addDirs: [codeProject.path],
    env: { CLAUDE_CODE_ADDITIONAL_DIRECTORIES_CLAUDE_MD: "1" },
    mcpServers: projectServersFor(codeProject.path, account?.configDir),
  };
  if (!branchable(session, codeProject)) return contribution;
  return { ...contribution, settings: mainCheckoutFence(codeProject.path) };
}

export function startServices(): void {
  clearAgentRunFiles();
  onAgentStopped((sessionId, reason) => {
    if (reason === "closed") workspaceNames.delete(sessionId);
  });
  registerSpawnSource("nex", (context) => ({
    env: { CLAUDE_CODE_ARTIFACT: "1" },
    note: nexNote(
      context,
      workspaceNameFor(context.session.id, context.workspaceId),
      branchable(context.session, context.codeProject),
    ),
  }));
  registerSpawnSource("chat", chatSpawn);
  registerSpawnSource("agent", savedAgentSpawn);
  initNexMcp();
  initMemory();
  initBranchSetup();
  initBranchMoves();
  initSavedAgents();
  initBackground();
}

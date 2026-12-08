import type { Server } from "http";
import { app } from "electron";
import * as sessionRepo from "@native/db/repositories/session.repo";
import { onAgentStopped, refreshAllAgentSpawns } from "@native/agents/agent-runner";
import { registerSpawnSource, type SpawnContext } from "@native/agents/spawn-plan";
import { nexToolsNote } from "@native/nex-mcp/note";
import type { McpHandlers } from "@native/nex-mcp/protocol";
import {
  NEX_MCP_SERVER,
  findNexTool,
  nexToolContext,
  nexToolsFor,
  registerNexTools,
} from "@native/nex-mcp/registry";
import { MCP_PATH, createNexMcpServer, listenOnLoopback } from "@native/nex-mcp/server";
import { dropToken, sessionForToken, tokenFor } from "@native/nex-mcp/tokens";
import { closeAgentBrowser } from "@native/browser/agent-browser";
import { branchable } from "@native/chats/branchable";
import { branchTools } from "@native/nex-mcp/tools/branch";
import { browserTools } from "@native/nex-mcp/tools/browser";
import { changeTools } from "@native/nex-mcp/tools/changes";
import { commandTools } from "@native/nex-mcp/tools/commands";
import { envTools } from "@native/nex-mcp/tools/env";
import { handoffTools } from "@native/nex-mcp/tools/handoff";
import { notesTools } from "@native/nex-mcp/tools/notes";
import { notifyTools } from "@native/nex-mcp/tools/notify";
import { forgetShells, shellTools } from "@native/nex-mcp/tools/shells";
import { taskTools } from "@native/nex-mcp/tools/task";
import { viewTools } from "@native/nex-mcp/tools/view";

export { sendNexCommand } from "@native/nex-mcp/broadcast";

let server: Server | null = null;
let port: number | null = null;

function liveSession(token: string): string | null {
  const sessionId = sessionForToken(token);
  if (!sessionId) return null;
  const session = sessionRepo.getById(sessionId);
  if (session && !session.archived) return sessionId;
  dropToken(sessionId);
  return null;
}

function handlersFor(sessionId: string): McpHandlers | null {
  const context = nexToolContext(sessionId);
  if (!context) return null;
  return {
    serverInfo: { name: NEX_MCP_SERVER, version: app.getVersion() },
    listTools: () =>
      nexToolsFor(context).map(({ name, description, inputSchema }) => ({
        name,
        description,
        inputSchema,
      })),
    callTool: async (name, input) => {
      const tool = findNexTool(name, context);
      if (!tool) return { text: `Unknown tool: ${name}`, isError: true };
      return tool.handler(input, context);
    },
  };
}

function nexToolsSpawn({ session, codeProject }: SpawnContext) {
  if (port === null) return null;
  return {
    mcpServers: {
      [NEX_MCP_SERVER]: {
        type: "http",
        url: `http://127.0.0.1:${port}${MCP_PATH}`,
        headers: { Authorization: `Bearer ${tokenFor(session.id)}` },
      },
    },
    allow: [`mcp__${NEX_MCP_SERVER}__*`],
    note: nexToolsNote(session.kind, {
      branchable: branchable(session, codeProject),
      project: codeProject !== null,
    }),
  };
}

const START_TRIES = 3;
const RETRY_MS = 5_000;

function startServer(triesLeft: number) {
  const created = createNexMcpServer({ sessionFor: liveSession, handlersFor });
  server = created;
  listenOnLoopback(created)
    .then((listening) => {
      port = listening;
      created.on("error", (error) => console.warn("The Nex MCP server failed:", error));
      registerSpawnSource("nex-tools", nexToolsSpawn);
      refreshAllAgentSpawns();
    })
    .catch((error: unknown) => {
      server = null;
      console.warn("The Nex MCP server couldn't start:", error);
      if (triesLeft > 1) setTimeout(() => startServer(triesLeft - 1), RETRY_MS);
    });
}

export function initNexMcp(): void {
  if (server) return;
  registerNexTools("view", viewTools);
  registerNexTools("task", taskTools);
  registerNexTools("notes", notesTools);
  registerNexTools("notify", notifyTools);
  registerNexTools("handoff", handoffTools);
  registerNexTools("branch", branchTools);
  registerNexTools("env", envTools);
  registerNexTools("commands", commandTools);
  registerNexTools("shells", shellTools);
  registerNexTools("changes", changeTools);
  registerNexTools("browser", browserTools);
  onAgentStopped((sessionId, reason) => {
    if (reason !== "closed") return;
    dropToken(sessionId);
    closeAgentBrowser(sessionId);
    forgetShells(sessionId);
  });

  startServer(START_TRIES);
}

export function nexMcpStatus(): { running: boolean; port: number | null } {
  return { running: port !== null, port };
}

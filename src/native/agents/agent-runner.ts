import { execFile, spawn, type ChildProcessWithoutNullStreams } from "child_process";
import { extraAgentArgs } from "@native/main/preferences";
import { randomUUID } from "crypto";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import { shell } from "electron";
import * as agentRepo from "@native/db/repositories/agent.repo";
import * as agentAccountRepo from "@native/db/repositories/agent-account.repo";
import * as sessionRepo from "@native/db/repositories/session.repo";
import * as settingsRepo from "@native/db/repositories/settings.repo";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import {
  cliEffort,
  cliFlags,
  cliMode,
  cliModel,
  modeFromCli,
  readAgentSettings,
  saveAgentSettings,
  ultracodeOn,
  type AgentSettings,
} from "@native/agents/agent-settings";
import { toAgentCommands, type AgentCommand } from "@native/agents/agent-commands";
import {
  modelSupportsEffort,
  rememberAgentModels,
  toAgentModels,
} from "@native/agents/agent-models";
import {
  isRemovable,
  mcpAddArgs,
  toMcpServers,
  type McpAddInput,
  type McpServer,
} from "@native/agents/mcp-servers";
import { toContextUsage, type ContextUsage } from "@native/agents/context-usage";
import { agentFlagSettings } from "@native/agents/attribution";
import {
  allowedByPlan,
  collectSpawn,
  spawnArgs,
  spawnEnv,
  type SpawnContext,
  type SpawnPlan,
} from "@native/agents/spawn-plan";
import { sessionPlace } from "@native/chats/session-place";
import { sharedMcpArgs } from "@native/agents/shared-mcp";
import { rememberPastClaudeSession } from "@native/agents/agent-history";
import { carryTranscript, slim, transcriptPath } from "@native/agents/transcript";
import { STREAM_FLUSH_MS, StreamGate, type StreamLine } from "@native/agents/stream-gate";
import { heldTurnIsClean, prefixMessage } from "@native/agents/turn-hold";
import {
  contextTokensOf,
  IDLE_COMPACT_MS,
  IDLE_COMPACT_WATCHDOG_MS,
  idleCompactionOn,
  shouldCompactIdle,
} from "@native/agents/idle-compact";
import { isSessionLive, onAttentionChange } from "@native/agents/attention";
import { getMainWindow } from "@native/main/app-window";
import { requestPermission, dropPermissionsFor } from "@native/agents/permissions";
import { clearBackground, trackBackground } from "@native/agents/background-tracker";
import { endEnvCommands, trackEnvCommands } from "@native/environments/env-command-tracker";
import { endTrackedAgentTasks, trackAgentTasks } from "@native/agents/agent-task-tracker";
import { IPC } from "@native/ipc/channels";
import { getNexDir } from "@native/paths";
import { isReplay, steer, takeSteer, turnContinues, type Steer } from "@native/agents/steering";

export type AgentRunState = "running" | "idle";

export interface AgentLiveEvent {
  sessionId: string;
  event: Record<string, unknown>;
}

interface RunningAgent {
  child: ChildProcessWithoutNullStreams;
  state: AgentRunState;
  buffer: string;
  scanned: number;
  settings: AgentSettings;
  restartWhenIdle: boolean;
  plan: SpawnPlan;
  signature: string;
  claudeSessionId: string | null;
  initRequestId: string;
  cwd: string;
  command: string;
  env: Record<string, string>;
  stderr: string[];
  interrupted: boolean;
  heldTurnEnd: ((clean: boolean) => void) | null;
  swapping: boolean;
  closed: boolean;
  onSwapExit: ((closed: boolean) => void) | null;
  configDir: string;
  contextTokens: number;
  idleCompactTimer: ReturnType<typeof setTimeout> | null;
  idleCompacting: ReturnType<typeof setTimeout> | null;
  steering: Steer[];
  continuation: ReturnType<typeof setTimeout> | null;
}

export type AgentMessage = string | Record<string, unknown>[];

export interface SendGate {
  before(sessionId: string): void;
  prefix(sessionId: string): string | null;
}

const SWAP_KILL_MS = 3_000;
const CONTINUATION_WAIT_MS = 15_000;
const swapping = new Set<string>();
const heldMessages = new Map<string, AgentMessage[]>();
let sendGate: SendGate | null = null;

export function setSendGate(gate: SendGate): void {
  sendGate = gate;
}

export const isSwapping = (sessionId: string) => swapping.has(sessionId);

const commandsBySession = new Map<string, AgentCommand[]>();
const waitingResponses = new Map<string, (response: Record<string, unknown> | null) => void>();
const requestSubtypes = new Map<string, string>();
const unsupportedRequests = new Set<string>();
const UNSUPPORTED = /unsupported|unknown|not supported/i;
const CONTROL_TIMEOUT_MS = 15_000;
const STDERR_LINES = 40;
let latestCommands: AgentCommand[] = [];

const runDir = () => join(getNexDir(), "run");
const mcpConfigFile = (sessionId: string) => join(runDir(), `mcp-${sessionId}.json`);

function dropMcpConfig(sessionId: string) {
  rmSync(mcpConfigFile(sessionId), { force: true });
}

export function clearAgentRunFiles(): void {
  rmSync(runDir(), { recursive: true, force: true });
}

function planMcpConfig(sessionId: string, plan: SpawnPlan): string[] {
  if (Object.keys(plan.mcpServers).length === 0) return [];
  const file = mcpConfigFile(sessionId);
  mkdirSync(runDir(), { recursive: true });
  writeFileSync(file, JSON.stringify({ mcpServers: plan.mcpServers }), { mode: 0o600 });
  return [file];
}

const STREAM_ARGS = [
  "--print",
  "--input-format",
  "stream-json",
  "--output-format",
  "stream-json",
  "--include-partial-messages",
  "--replay-user-messages",
  "--verbose",
  "--permission-prompt-tool",
  "stdio",
  "--allow-dangerously-skip-permissions",
];

const FORWARDED = new Set(["stream_event", "assistant", "user", "result", "system"]);

const agents = new Map<string, RunningAgent>();

function broadcast(channel: string, payload: unknown) {
  const window = getMainWindow();
  if (window && !window.isDestroyed()) window.webContents.send(channel, payload);
}

const gates = new Map<string, StreamGate>();
const gateTimers = new Map<string, ReturnType<typeof setTimeout>>();

function sendAgentEvents(sessionId: string, events: readonly StreamLine[]) {
  for (const event of events) {
    broadcast(IPC.AGENT_EVENT, { sessionId, event } satisfies AgentLiveEvent);
  }
}

function gateFor(sessionId: string): StreamGate {
  let gate = gates.get(sessionId);
  if (!gate) {
    gate = new StreamGate(isSessionLive(sessionId));
    gates.set(sessionId, gate);
  }
  return gate;
}

function flushStream(sessionId: string) {
  const timer = gateTimers.get(sessionId);
  if (timer) clearTimeout(timer);
  gateTimers.delete(sessionId);
  const gate = gates.get(sessionId);
  if (gate) sendAgentEvents(sessionId, gate.flush());
}

function endStream(sessionId: string) {
  flushStream(sessionId);
  gates.get(sessionId)?.reset();
}

function forwardEvent(sessionId: string, event: StreamLine) {
  const gate = gateFor(sessionId);
  sendAgentEvents(sessionId, gate.push(event));
  if (!gate.hasPending || gateTimers.has(sessionId)) return;
  gateTimers.set(
    sessionId,
    setTimeout(() => {
      gateTimers.delete(sessionId);
      sendAgentEvents(sessionId, gate.flush());
    }, STREAM_FLUSH_MS),
  );
}

onAttentionChange(() => {
  for (const [sessionId, gate] of gates) {
    const live = isSessionLive(sessionId);
    if (!live) flushStream(sessionId);
    sendAgentEvents(sessionId, gate.setLive(live));
  }
});

// The toasts read the whole tool_result text (a PR url can sit anywhere in it), so only the result is clipped.
function slimLive(event: StreamLine): StreamLine {
  if (!("tool_use_result" in event)) return event;
  const { toolUseResult } = slim({ toolUseResult: event.tool_use_result });
  return { ...event, tool_use_result: toolUseResult };
}

const activityListeners = new Set<(sessionId: string, state: AgentRunState) => void>();

export interface AgentTurnEnd {
  answer: string;
  isError: boolean;
}

export type AgentStopReason = "interrupt" | "stop" | "closed";

const turnEndListeners = new Set<(sessionId: string, turn: AgentTurnEnd) => void>();
const stoppedListeners = new Set<(sessionId: string, reason: AgentStopReason) => void>();

export function onAgentTurnEnd(
  listener: (sessionId: string, turn: AgentTurnEnd) => void,
): () => void {
  turnEndListeners.add(listener);
  return () => turnEndListeners.delete(listener);
}

export function onAgentStopped(
  listener: (sessionId: string, reason: AgentStopReason) => void,
): () => void {
  stoppedListeners.add(listener);
  return () => stoppedListeners.delete(listener);
}

function notifyAll<A extends unknown[]>(listeners: Set<(...args: A) => void>, ...args: A) {
  for (const listener of listeners) {
    try {
      listener(...args);
    } catch (error) {
      console.warn("An agent listener failed:", error);
    }
  }
}

function restartBetweenTurns(sessionId: string, agent: RunningAgent) {
  if (agent.state === "idle") stopAgent(sessionId);
  else agent.restartWhenIdle = true;
}

function spawnContext(sessionId: string): SpawnContext | null {
  const place = sessionPlace(sessionId);
  if (!place) return null;
  const { session } = place;
  const account = session.accountId ? agentAccountRepo.getById(session.accountId) : null;
  return { ...place, account, agentSessionId: agentTerminal(sessionId)?.agentSessionId ?? "" };
}

export function refreshAgentSystemNote(sessionId: string): void {
  const agent = agents.get(sessionId);
  const context = agent && spawnContext(sessionId);
  if (agent && context && collectSpawn(context).signature !== agent.signature) {
    restartBetweenTurns(sessionId, agent);
  }
}

export function refreshAllAgentSpawns(): void {
  for (const sessionId of [...agents.keys()]) refreshAgentSystemNote(sessionId);
}

export function agentState(sessionId: string): AgentRunState | null {
  return agents.get(sessionId)?.state ?? null;
}

export function onAgentActivity(
  listener: (sessionId: string, state: AgentRunState) => void,
): () => void {
  activityListeners.add(listener);
  return () => activityListeners.delete(listener);
}

function setState(sessionId: string, state: AgentRunState) {
  flushStream(sessionId);
  const agent = agents.get(sessionId);
  if (agent) agent.state = state;
  broadcast(IPC.AGENT_STATE, { sessionId, state });
  for (const listener of activityListeners) listener(sessionId, state);
}

function write(sessionId: string, message: unknown) {
  const agent = agents.get(sessionId);
  if (agent && !agent.swapping) agent.child.stdin.write(`${JSON.stringify(message)}\n`);
}

function control(sessionId: string, request: Record<string, unknown>) {
  write(sessionId, { type: "control_request", request_id: randomUUID(), request });
}

function agentTerminal(sessionId: string) {
  return terminalRepo.getBySession(sessionId).find((terminal) => terminal.type === "agent") ?? null;
}

// Claude Code can move a conversation to a new session id (a fork, a slash command), and the
// transcript Nex shows follows whichever id the stream last reported.
function rememberClaudeSession(sessionId: string, claudeSessionId: string) {
  const agent = agents.get(sessionId);
  if (!agent || agent.claudeSessionId === claudeSessionId) return;
  agent.claudeSessionId = claudeSessionId;
  const terminal = agentTerminal(sessionId);
  if (!terminal || terminal.agentSessionId === claudeSessionId) return;
  if (terminal.agentSessionId) rememberPastClaudeSession(sessionId, terminal.agentSessionId);
  terminalRepo.setAgentSessionId(terminal.id, claudeSessionId);
}

function claudeSessionArgs(terminalId: string): string[] {
  const terminal = terminalRepo.getById(terminalId);
  const existing = terminal?.agentSessionId;
  const transcript = transcriptPath(terminalId);
  if (existing && transcript?.endsWith(`${existing}.jsonl`)) return ["--resume", existing];
  const fresh = existing ?? randomUUID();
  if (!existing) terminalRepo.setAgentSessionId(terminalId, fresh);
  return ["--session-id", fresh];
}

async function handleControl(sessionId: string, message: Record<string, unknown>) {
  const request = message.request as Record<string, unknown> | undefined;
  const requestId = message.request_id as string;
  if (request?.subtype !== "can_use_tool") {
    write(sessionId, {
      type: "control_response",
      response: { subtype: "error", request_id: requestId, error: "Unsupported request" },
    });
    return;
  }
  const input = (request.input as Record<string, unknown>) ?? {};
  const toolName = String(request.tool_name ?? "");
  if (allowedByPlan(agents.get(sessionId)?.plan.allow ?? [], toolName, input)) {
    write(sessionId, {
      type: "control_response",
      response: {
        subtype: "success",
        request_id: requestId,
        response: { behavior: "allow", updatedInput: input },
      },
    });
    return;
  }
  const answer = await requestPermission({
    sessionId,
    tool: toolName,
    input,
    suggestions: (request.permission_suggestions as unknown[]) ?? [],
  });
  const response =
    answer.behavior === "allow"
      ? {
          behavior: "allow",
          updatedInput: answer.updatedInput ?? input,
          ...(answer.remember && { updatedPermissions: request.permission_suggestions ?? [] }),
        }
      : {
          behavior: "deny",
          message: answer.message
            ? `The user denied this and said: ${answer.message}`
            : "The user denied this.",
        };
  write(sessionId, {
    type: "control_response",
    response: { subtype: "success", request_id: requestId, response },
  });
}

function handleControlResponse(sessionId: string, message: Record<string, unknown>) {
  const agent = agents.get(sessionId);
  const response = message.response as
    | {
        request_id?: string;
        subtype?: string;
        error?: unknown;
        response?: { commands?: unknown; models?: unknown };
      }
    | undefined;
  const asked = response?.request_id ? requestSubtypes.get(response.request_id) : undefined;
  if (asked && response?.subtype === "error" && UNSUPPORTED.test(String(response.error ?? ""))) {
    unsupportedRequests.add(asked);
  }
  const waiting = response?.request_id ? waitingResponses.get(response.request_id) : undefined;
  if (waiting && response?.request_id) {
    waitingResponses.delete(response.request_id);
    requestSubtypes.delete(response.request_id);
    waiting(
      response.subtype === "success"
        ? ((response.response ?? {}) as Record<string, unknown>)
        : null,
    );
    return;
  }
  if (!agent || response?.request_id !== agent.initRequestId) return;
  if (rememberAgentModels(toAgentModels(response.response?.models))) {
    broadcast(IPC.AGENT_MODELS, null);
  }
  const commands = toAgentCommands(response.response?.commands, agent.cwd);
  commandsBySession.set(sessionId, commands);
  latestCommands = commands;
  broadcast(IPC.AGENT_COMMANDS, { sessionId });
}

function handleLine(sessionId: string, line: string) {
  let message: Record<string, unknown>;
  try {
    message = JSON.parse(line) as Record<string, unknown>;
  } catch {
    return;
  }
  if (message.type === "control_request") {
    void handleControl(sessionId, message);
    return;
  }
  if (message.type === "control_response") {
    handleControlResponse(sessionId, message);
    return;
  }
  if (message.type !== "stream_event") flushStream(sessionId);
  if (isReplay(message)) {
    const agent = agents.get(sessionId);
    if (!agent || !takeSteer(agent.steering, message)) return;
    agent.interrupted = false;
    if (agent.state !== "running") setState(sessionId, "running");
    forwardEvent(sessionId, message);
    return;
  }
  const claudeSessionId = message.session_id;
  if (typeof claudeSessionId === "string") rememberClaudeSession(sessionId, claudeSessionId);
  if (
    message.type === "system" &&
    message.subtype === "status" &&
    message.status === "requesting"
  ) {
    setState(sessionId, "running");
  }
  if (message.type === "system" && typeof message.permissionMode === "string") {
    rememberMode(sessionId, message.permissionMode);
  }
  const contextTokens = contextTokensOf(message);
  const tracked = agents.get(sessionId);
  if (tracked && contextTokens !== null) tracked.contextTokens = contextTokens;
  const idleCompactEnd = message.type === "result" && Boolean(tracked?.idleCompacting);
  if (idleCompactEnd && tracked) {
    endIdleCompact(tracked);
    tracked.contextTokens = 0;
    message = { ...message, nex_idle_compact: true };
  } else if (message.type === "result" && tracked && turnContinues(tracked.steering)) {
    message = { ...message, nex_turn_continues: true };
    awaitContinuation(sessionId, tracked, message);
  } else if (message.type === "result" && endTurn(sessionId, message) === "held") {
    return;
  }
  trackBackground(sessionId, message);
  trackEnvCommands(sessionId, message);
  trackAgentTasks(sessionId, message);
  if (message.type === "user") forwardEvent(sessionId, slimLive(message));
  else if (FORWARDED.has(message.type as string)) forwardEvent(sessionId, message);
}

function endTurn(sessionId: string, result: Record<string, unknown>): "held" | "ended" {
  const agent = agents.get(sessionId);
  if (agent?.continuation) clearTimeout(agent.continuation);
  if (agent) agent.continuation = null;
  const held = agent?.heldTurnEnd;
  if (agent && held) agent.heldTurnEnd = null;
  if (agent && held && heldTurnIsClean(result, agent.interrupted)) {
    held(true);
    return "held";
  }
  setState(sessionId, "idle");
  notifyAll(turnEndListeners, sessionId, {
    answer: typeof result.result === "string" ? result.result : "",
    isError: result.is_error === true,
  });
  held?.(false);
  const current = agents.get(sessionId);
  if (current?.restartWhenIdle && !current.swapping) stopAgent(sessionId);
  else if (current) armIdleCompact(sessionId, current);
  return "ended";
}

function awaitContinuation(
  sessionId: string,
  agent: RunningAgent,
  result: Record<string, unknown>,
) {
  if (agent.continuation) clearTimeout(agent.continuation);
  agent.continuation = setTimeout(() => {
    agent.continuation = null;
    if (agents.get(sessionId) !== agent || !agent.steering.some((item) => item.results > 0)) {
      return;
    }
    agent.steering = [];
    endTurn(sessionId, result);
  }, CONTINUATION_WAIT_MS);
}

function cancelIdleCompact(agent: RunningAgent | undefined) {
  if (!agent?.idleCompactTimer) return;
  clearTimeout(agent.idleCompactTimer);
  agent.idleCompactTimer = null;
}

function endIdleCompact(agent: RunningAgent) {
  if (agent.idleCompacting) clearTimeout(agent.idleCompacting);
  agent.idleCompacting = null;
}

function armIdleCompact(sessionId: string, agent: RunningAgent) {
  cancelIdleCompact(agent);
  const armedAt = Date.now();
  agent.idleCompactTimer = setTimeout(() => {
    agent.idleCompactTimer = null;
    if (agents.get(sessionId) !== agent) return;
    const ready = shouldCompactIdle({
      waitedMs: Date.now() - armedAt,
      idle: agent.state === "idle",
      swapping: agent.swapping || swapping.has(sessionId),
      waitingMessages: heldMessages.has(sessionId),
      contextTokens: agent.contextTokens,
      enabled: idleCompactionOn(agent.configDir),
    });
    if (!ready) return;
    agent.idleCompacting = setTimeout(() => endIdleCompact(agent), IDLE_COMPACT_WATCHDOG_MS);
    write(sessionId, { type: "user", message: { role: "user", content: "/compact" } });
  }, IDLE_COMPACT_MS);
}

function rememberMode(sessionId: string, cli: string) {
  const agent = agents.get(sessionId);
  const mode = modeFromCli(cli);
  if (!agent || !mode || agent.settings.mode === mode) return;
  agent.settings = { ...agent.settings, mode };
  saveAgentSettings(sessionId, agent.settings);
}

function start(sessionId: string): RunningAgent {
  if (swapping.has(sessionId)) throw new Error("This conversation is moving");
  const running = agents.get(sessionId);
  if (running) return running;

  const session = sessionRepo.getById(sessionId);
  const agent = session?.agentId ? agentRepo.getById(session.agentId) : null;
  const terminal = agentTerminal(sessionId);
  if (!session || !agent || !terminal) throw new Error("This task has no agent to run");
  if (!existsSync(session.worktreePath)) {
    endStream(sessionId);
    sendAgentEvents(sessionId, [
      { type: "nex_exit", code: null, log: "", reason: "missing-worktree" },
    ]);
    throw new Error("This task's worktree no longer exists");
  }
  const account = session.accountId ? agentAccountRepo.getById(session.accountId) : null;
  const ownConfig = Boolean(
    account && agent.configEnvVar && account.configDir !== agent.defaultConfigDir,
  );

  const sessionArgs = claudeSessionArgs(terminal.id);
  const context = spawnContext(sessionId);
  if (!context) throw new Error("This task has no project");
  const plan = collectSpawn(context);
  const env = spawnEnv(
    process.env,
    plan,
    account && ownConfig ? { [agent.configEnvVar]: account.configDir } : {},
  );
  const settings = readAgentSettings(sessionId);
  const mcpConfigs = [
    ...(account && ownConfig ? sharedMcpArgs(account.configDir).slice(1) : []),
    ...planMcpConfig(sessionId, plan),
  ];
  const child = spawn(
    agent.command,
    spawnArgs(plan, {
      stream: STREAM_ARGS,
      flags: cliFlags(settings, modelSupportsEffort(cliModel(settings.model)), plan),
      session: sessionArgs,
      mcpConfigs,
      agent: agent.args,
      extra: extraAgentArgs(),
    }),
    { cwd: session.worktreePath, env },
  );
  const entry: RunningAgent = {
    child,
    state: "idle",
    buffer: "",
    scanned: 0,
    settings,
    restartWhenIdle: false,
    plan,
    signature: plan.signature,
    claudeSessionId: null,
    initRequestId: randomUUID(),
    cwd: session.worktreePath,
    command: agent.command,
    env,
    stderr: [],
    interrupted: false,
    heldTurnEnd: null,
    swapping: false,
    closed: false,
    onSwapExit: null,
    configDir: account && ownConfig ? account.configDir : agent.defaultConfigDir,
    contextTokens: 0,
    idleCompactTimer: null,
    idleCompacting: null,
    steering: [],
    continuation: null,
  };
  agents.set(sessionId, entry);

  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => {
    entry.buffer += chunk;
    let from = 0;
    let newline = entry.buffer.indexOf("\n", entry.scanned);
    while (newline >= 0) {
      const line = entry.buffer.slice(from, newline).trim();
      from = newline + 1;
      try {
        if (line) handleLine(sessionId, line);
      } catch (error) {
        console.warn("An agent line failed:", error);
      }
      newline = entry.buffer.indexOf("\n", from);
    }
    entry.buffer = entry.buffer.slice(from);
    entry.scanned = entry.buffer.length;
  });
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk: string) => {
    entry.stderr = [...entry.stderr, ...chunk.split("\n").filter(Boolean)].slice(-STDERR_LINES);
  });
  child.stdin.on("error", () => {});
  let exited = false;
  const ended = (code: number | null) => {
    if (exited) return;
    exited = true;
    cancelIdleCompact(entry);
    endIdleCompact(entry);
    if (entry.swapping) {
      if (agents.get(sessionId) === entry) agents.delete(sessionId);
      cleanUpAfter(sessionId);
      entry.onSwapExit?.(entry.closed);
      return;
    }
    if (agents.get(sessionId) !== entry) return;
    agents.delete(sessionId);
    cleanUpAfter(sessionId);
    setState(sessionId, "idle");
    if (code !== 0) {
      sendAgentEvents(sessionId, [{ type: "nex_exit", code, log: entry.stderr.join("\n") }]);
    }
    const held = entry.heldTurnEnd;
    entry.heldTurnEnd = null;
    held?.(false);
  };
  child.on("error", () => ended(null));
  child.on("exit", (code) => ended(code));

  write(sessionId, {
    type: "control_request",
    request_id: entry.initRequestId,
    request: { subtype: "initialize", hooks: null },
  });
  return entry;
}

function cleanUpAfter(sessionId: string) {
  dropMcpConfig(sessionId);
  dropPermissionsFor(sessionId);
  clearBackground(sessionId);
  endEnvCommands(sessionId);
  endTrackedAgentTasks(sessionId);
  endStream(sessionId);
}

const isSlashCommand = (content: AgentMessage) =>
  typeof content === "string" && content.trimStart().startsWith("/");

function deliver(
  sessionId: string,
  content: AgentMessage,
  gated: boolean,
  id: string = randomUUID(),
) {
  const agent = start(sessionId);
  cancelIdleCompact(agent);
  const prefix = gated && !isSlashCommand(content) ? sendGate?.prefix(sessionId) : null;
  const message = prefix ? prefixMessage(content, prefix) : content;
  if (agent.state === "running" && !agent.interrupted && !isSlashCommand(content)) {
    agent.steering.push(steer(id));
  }
  agent.interrupted = false;
  write(sessionId, { type: "user", uuid: id, message: { role: "user", content: message } });
  if (!isSlashCommand(content)) setState(sessionId, "running");
}

const moveWaitsForTurn = (sessionId: string) =>
  Boolean(agents.get(sessionId)?.heldTurnEnd) && agentWorking(sessionId);

export function sendToAgent(sessionId: string, content: AgentMessage, id?: string): void {
  const waits = moveWaitsForTurn(sessionId);
  if (!waits) sendGate?.before(sessionId);
  if (waits || swapping.has(sessionId)) {
    heldMessages.set(sessionId, [...(heldMessages.get(sessionId) ?? []), content]);
    if (!isSlashCommand(content)) setState(sessionId, "running");
    return;
  }
  deliver(sessionId, content, true, id);
}

function sendHeld(sessionId: string, gated: boolean) {
  const held = heldMessages.get(sessionId) ?? [];
  heldMessages.delete(sessionId);
  for (const content of held) {
    try {
      deliver(sessionId, content, gated);
    } catch (error) {
      console.warn("A held message couldn't be sent:", error);
    }
  }
}

function moveFailed(sessionId: string, error: unknown) {
  setState(sessionId, "idle");
  endStream(sessionId);
  sendAgentEvents(sessionId, [
    {
      type: "nex_exit",
      code: null,
      log: error instanceof Error ? error.message : String(error),
      reason: "move-failed",
    },
  ]);
}

function waitForSwapExit(entry: RunningAgent): Promise<boolean> {
  entry.swapping = true;
  entry.heldTurnEnd = null;
  return new Promise((resolve) => {
    const timer = setTimeout(() => entry.child.kill(), SWAP_KILL_MS);
    entry.onSwapExit = (closed) => {
      clearTimeout(timer);
      resolve(closed);
    };
    entry.child.stdin.end();
  });
}

export async function swapAgent(
  sessionId: string,
  apply: () => void,
  then?: () => void,
): Promise<void> {
  swapping.add(sessionId);
  const entry = agents.get(sessionId);
  if (entry && (await waitForSwapExit(entry))) {
    swapping.delete(sessionId);
    heldMessages.delete(sessionId);
    throw new Error("This conversation was closed");
  }
  try {
    apply();
  } catch (error) {
    swapping.delete(sessionId);
    moveFailed(sessionId, error);
    sendHeld(sessionId, false);
    throw error;
  }
  swapping.delete(sessionId);
  try {
    then?.();
  } catch (error) {
    moveFailed(sessionId, error);
  }
  sendHeld(sessionId, true);
}

export function holdTurnEnd(sessionId: string, then: (clean: boolean) => void): boolean {
  const agent = agents.get(sessionId);
  if (!agent || agent.state !== "running" || agent.swapping) return false;
  agent.heldTurnEnd = then;
  return true;
}

export function agentWorking(sessionId: string): boolean {
  const agent = agents.get(sessionId);
  return Boolean(agent && agent.state === "running" && !agent.interrupted && !agent.swapping);
}

export function agentSettingsOf(sessionId: string): AgentSettings {
  return agents.get(sessionId)?.settings ?? readAgentSettings(sessionId);
}

export function warmAgent(sessionId: string): void {
  try {
    start(sessionId);
  } catch {
    /* a task without an agent has nothing to warm */
  }
}

export function agentCommands(sessionId: string): AgentCommand[] {
  return commandsBySession.get(sessionId) ?? latestCommands;
}

export function interruptAgent(sessionId: string, reason: "interrupt" | "stop" = "stop"): void {
  const agent = agents.get(sessionId);
  if (!agent) return;
  agent.interrupted = true;
  control(sessionId, { subtype: "interrupt" });
  setState(sessionId, "idle");
  notifyAll(stoppedListeners, sessionId, reason);
}

export async function stopAgentTask(sessionId: string, taskId: string): Promise<boolean> {
  if (!agents.has(sessionId)) return false;
  return (await ask(sessionId, { subtype: "stop_task", task_id: taskId })) !== null;
}

export function configureAgent(sessionId: string, settings: AgentSettings): void {
  saveAgentSettings(sessionId, settings);
  const agent = agents.get(sessionId);
  if (!agent || agent.swapping) return;
  const before = agent.settings;
  agent.settings = settings;
  const restart = () => restartBetweenTurns(sessionId, agent);
  const live: Promise<Record<string, unknown> | null>[] = [];
  if (before.model !== settings.model) {
    live.push(ask(sessionId, { subtype: "set_model", model: cliModel(settings.model) }));
  }
  if (before.mode !== settings.mode) {
    live.push(ask(sessionId, { subtype: "set_permission_mode", mode: cliMode(settings.mode) }));
  }
  if (cliEffort(before.effort) !== cliEffort(settings.effort)) return restart();
  if (ultracodeOn(before) !== ultracodeOn(settings)) {
    const flags = agentFlagSettings({
      ultracode: ultracodeOn(settings),
      allow: agent.plan.allow,
      settings: agent.plan.settings,
    });
    live.push(ask(sessionId, { subtype: "apply_flag_settings", settings: flags }));
  }
  void Promise.all(live).then((answers) => {
    if (answers.some((answer) => answer === null) && agents.get(sessionId) === agent) restart();
  });
}

function ask(sessionId: string, request: Record<string, unknown>) {
  const subtype = String(request.subtype);
  if (unsupportedRequests.has(subtype)) return Promise.resolve(null);
  start(sessionId);
  const requestId = randomUUID();
  requestSubtypes.set(requestId, subtype);
  return new Promise<Record<string, unknown> | null>((resolve) => {
    const timer = setTimeout(() => {
      waitingResponses.delete(requestId);
      requestSubtypes.delete(requestId);
      resolve(null);
    }, CONTROL_TIMEOUT_MS);
    waitingResponses.set(requestId, (response) => {
      clearTimeout(timer);
      resolve(response);
    });
    write(sessionId, { type: "control_request", request_id: requestId, request });
  });
}

const contextKey = (sessionId: string) => `agent-context:${sessionId}`;

export async function agentContext(sessionId: string): Promise<ContextUsage | null> {
  const usage = toContextUsage(await ask(sessionId, { subtype: "get_context_usage" }));
  if (usage) settingsRepo.set(contextKey(sessionId), usage);
  return usage ?? lastAgentContext(sessionId);
}

export function lastAgentContext(sessionId: string): ContextUsage | null {
  return settingsRepo.get<ContextUsage | null>(contextKey(sessionId), null);
}

export async function mcpStatus(sessionId: string): Promise<McpServer[]> {
  const response = await ask(sessionId, { subtype: "mcp_status" });
  return toMcpServers(response?.mcpServers);
}

export async function mcpToggle(sessionId: string, name: string, enabled: boolean) {
  await ask(sessionId, { subtype: "mcp_toggle", serverName: name, enabled });
  return mcpStatus(sessionId);
}

export async function mcpReconnect(sessionId: string, name: string) {
  await ask(sessionId, { subtype: "mcp_reconnect", serverName: name });
  return mcpStatus(sessionId);
}

const SIGN_IN_TIMEOUT_MS = 180_000;
const SIGN_IN_POLL_MS = 2_000;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export async function mcpSignIn(sessionId: string, name: string): Promise<McpServer[]> {
  const response = await ask(sessionId, { subtype: "mcp_authenticate", serverName: name });
  if (typeof response?.authUrl !== "string") return mcpReconnect(sessionId, name);
  void shell.openExternal(response.authUrl);
  const reconnectEachTime = response.callbackExpected === false;
  const deadline = Date.now() + SIGN_IN_TIMEOUT_MS;
  while (Date.now() < deadline && agents.has(sessionId)) {
    await pause(SIGN_IN_POLL_MS);
    const servers = reconnectEachTime
      ? await mcpReconnect(sessionId, name)
      : await mcpStatus(sessionId);
    if (servers.find((server) => server.name === name)?.status === "connected") return servers;
  }
  return mcpStatus(sessionId);
}

export async function mcpRemove(sessionId: string, name: string): Promise<McpServer[]> {
  const server = (await mcpStatus(sessionId)).find((item) => item.name === name);
  if (!server || !isRemovable(server)) return mcpToggle(sessionId, name, false);
  const agent = start(sessionId);
  await new Promise<void>((resolve, reject) =>
    execFile(
      agent.command,
      ["mcp", "remove", name, "--scope", server.source],
      { cwd: agent.cwd, env: agent.env },
      (error) => (error ? reject(error) : resolve()),
    ),
  );
  restartBetweenTurns(sessionId, agent);
  return (await mcpStatus(sessionId)).filter((item) => item.name !== name);
}

export async function mcpAdd(sessionId: string, input: McpAddInput): Promise<McpServer[]> {
  const args = mcpAddArgs(input);
  const agent = start(sessionId);
  await new Promise<void>((resolve, reject) =>
    execFile(agent.command, args, { cwd: agent.cwd, env: agent.env }, (error, _stdout, stderr) =>
      error ? reject(new Error(stderr.trim() || error.message)) : resolve(),
    ),
  );
  restartBetweenTurns(sessionId, agent);
  return mcpStatus(sessionId);
}

export function agentStates(): Record<string, AgentRunState> {
  return Object.fromEntries([...agents].map(([sessionId, agent]) => [sessionId, agent.state]));
}

export function stopAgent(sessionId: string): void {
  const agent = agents.get(sessionId);
  if (!agent) return;
  agents.delete(sessionId);
  cancelIdleCompact(agent);
  endIdleCompact(agent);
  agent.child.kill();
  endStream(sessionId);
  dropMcpConfig(sessionId);
  dropPermissionsFor(sessionId);
  clearBackground(sessionId);
}

export function closeAgent(sessionId: string): void {
  const agent = agents.get(sessionId);
  if (agent) agent.closed = true;
  heldMessages.delete(sessionId);
  stopAgent(sessionId);
  endStream(sessionId);
  gates.delete(sessionId);
  dropMcpConfig(sessionId);
  notifyAll(stoppedListeners, sessionId, "closed");
}

export function stopAllAgents(): void {
  for (const sessionId of [...agents.keys()]) stopAgent(sessionId);
}

export function switchAgentAccount(sessionId: string, accountId: string): void {
  const terminal = agentTerminal(sessionId);
  const account = agentAccountRepo.getById(accountId);
  if (!terminal || !account) throw new Error("No such account");
  carryTranscript(terminal.id, account.configDir);
  sessionRepo.update(sessionId, { accountId });
  stopAgent(sessionId);
}

const MODELS_PROBE_TIMEOUT_MS = 20_000;

interface ControlResponse {
  request_id?: string;
  response?: { models?: unknown };
}

function controlResponse(line: string): ControlResponse | null {
  try {
    const message = JSON.parse(line) as { type?: string; response?: ControlResponse };
    return message.type === "control_response" ? (message.response ?? null) : null;
  } catch {
    return null;
  }
}

export function refreshAgentModels(): void {
  const agent = agentRepo.getAll()[0];
  if (!agent) return;
  const requestId = randomUUID();
  const child = spawn(agent.command, [...STREAM_ARGS, ...agent.args], { cwd: getNexDir() });
  const stop = () => child.kill();
  const timer = setTimeout(stop, MODELS_PROBE_TIMEOUT_MS);
  let buffer = "";
  child.on("error", () => clearTimeout(timer));
  child.on("exit", () => clearTimeout(timer));
  child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
    buffer += chunk;
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      const response = controlResponse(line);
      if (response?.request_id !== requestId) continue;
      if (rememberAgentModels(toAgentModels(response.response?.models))) {
        broadcast(IPC.AGENT_MODELS, null);
      }
      stop();
    }
  });
  child.stdin.write(
    `${JSON.stringify({ type: "control_request", request_id: requestId, request: { subtype: "initialize" } })}\n`,
  );
}

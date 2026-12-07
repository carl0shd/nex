import { spawn, type IPty } from "node-pty";
import { app } from "electron";
import { mkdirSync, readFileSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "fs";
import { writeFile } from "fs/promises";
import { join } from "path";
import { IPC } from "@native/ipc/channels";
import { getMainWindow } from "@native/main/app-window";
import * as terminalRepo from "@native/db/repositories/terminal.repo";
import type { TerminalStatus, TerminalType } from "@native/db/types";
import type { SessionTrackerHandle } from "@native/agents/resume";
import type { AgentStatusMarkers } from "@native/agents/status-markers";
import { createStatusDetector, type StatusDetectorHandle } from "@native/pty/status-detector";
import { createPortDetector, type PortDetectorHandle } from "@native/pty/port-detector";
import {
  isPtyMark,
  replaySince,
  trimScrollback,
  type PtyMark,
  type PtyReplay,
} from "@native/pty/scrollback";
import { whichBinary } from "@native/which";
import { getNexDir } from "@native/paths";
import { preferredShell } from "@native/main/preferences";

interface ManagedTerminal {
  id: string;
  type: TerminalType;
  pty: IPty;
  buffer: string;
  epoch: number;
  end: number;
  cols: number;
  rows: number;
  exited: boolean;
  status: TerminalStatus;
  pendingData: string;
  flushHandle: NodeJS.Immediate | null;
  diskDirty: boolean;
  diskFlushTimer: NodeJS.Timeout | null;
  diskWriting: boolean;
  diskGeneration: number;
  diskClosed: boolean;
  sessionTracker: SessionTrackerHandle | null;
  statusDetector: StatusDetectorHandle | null;
  portDetector: PortDetectorHandle | null;
  startedAt: number;
  port: number | null;
}

export interface TerminalRuntime {
  startedAt: number;
  port: number | null;
}

const DISK_FLUSH_INTERVAL_MS = 3_000;
const RESUME_DIVIDER = "\r\n\x1b[2m─── resumed ───\x1b[0m\r\n";

interface SpawnOptions {
  id: string;
  type: TerminalType;
  command: string | null;
  args: string[];
  cwd: string;
  env?: Record<string, string>;
  cols?: number;
  rows?: number;
  runCommand?: string | null;
  trackerFactory?: () => SessionTrackerHandle | null;
  statusMarkers?: AgentStatusMarkers | null;
}

function bufferDir(): string {
  return join(getNexDir(), "terminals");
}

function bufferPath(id: string): string {
  return join(bufferDir(), `${id}.log`);
}

let bufferDirReady = false;
function ensureBufferDir(): void {
  if (bufferDirReady) return;
  try {
    mkdirSync(bufferDir(), { recursive: true });
    bufferDirReady = true;
  } catch {
    /* */
  }
}

function readBufferFile(id: string): string | null {
  try {
    return readFileSync(bufferPath(id), "utf8");
  } catch {
    return null;
  }
}

function writeBufferFile(id: string, data: string): void {
  ensureBufferDir();
  try {
    writeFileSync(bufferPath(id), data, "utf8");
  } catch {
    /* */
  }
}

function unlinkBufferFile(id: string): void {
  removeQuietly(bufferPath(id));
}

function removeQuietly(path: string): void {
  try {
    unlinkSync(path);
  } catch {
    /* */
  }
}

function scheduleDiskFlush(term: ManagedTerminal): void {
  if (term.type !== "shell" || term.diskClosed) return;
  term.diskDirty = true;
  if (term.diskFlushTimer || term.diskWriting) return;
  term.diskFlushTimer = setTimeout(() => void flushDiskAsync(term), DISK_FLUSH_INTERVAL_MS);
}

// A sync flush or a kill bumps the generation, so an older write in flight
// is dropped instead of renamed over the newer file (or recreating a deleted one).
async function flushDiskAsync(term: ManagedTerminal): Promise<void> {
  term.diskFlushTimer = null;
  if (!term.diskDirty || term.diskClosed) return;
  term.diskDirty = false;
  term.diskWriting = true;
  const generation = ++term.diskGeneration;
  const temp = `${bufferPath(term.id)}.${generation}.tmp`;
  ensureBufferDir();
  try {
    await writeFile(temp, term.buffer, "utf8");
    if (generation === term.diskGeneration && !term.diskClosed) {
      renameSync(temp, bufferPath(term.id));
    } else {
      removeQuietly(temp);
    }
  } catch {
    removeQuietly(temp);
  }
  term.diskWriting = false;
  if (term.diskDirty) scheduleDiskFlush(term);
}

function flushDiskSync(term: ManagedTerminal): void {
  if (term.type !== "shell" || term.diskClosed) return;
  if (term.diskFlushTimer) {
    clearTimeout(term.diskFlushTimer);
    term.diskFlushTimer = null;
  }
  if (!term.diskDirty && !term.diskWriting) return;
  term.diskDirty = false;
  term.diskGeneration++;
  writeBufferFile(term.id, term.buffer);
}

function closeDisk(term: ManagedTerminal): void {
  if (term.diskFlushTimer) clearTimeout(term.diskFlushTimer);
  term.diskFlushTimer = null;
  term.diskDirty = false;
  term.diskClosed = true;
  term.diskGeneration++;
}

const terminals = new Map<string, ManagedTerminal>();
const freshTerminalIds = new Set<string>();
const attachments = new Map<string, number>();
let nextEpoch = 1;

export function markTerminalFresh(id: string): void {
  freshTerminalIds.add(id);
}

export function isTerminalFresh(id: string): boolean {
  return freshTerminalIds.has(id);
}

export function unmarkTerminalFresh(id: string): void {
  freshTerminalIds.delete(id);
}

function defaultShell(): string {
  if (process.platform === "win32") return process.env.COMSPEC || "cmd.exe";
  return preferredShell() || process.env.SHELL || "/bin/bash";
}

function resolveCommand(cmd: string, envPath: string): string {
  return whichBinary(cmd, envPath) ?? cmd;
}

function send(channel: string, payload: unknown): void {
  const win = getMainWindow();
  if (!win || win.isDestroyed()) return;
  win.webContents.send(channel, payload);
}

function flushPending(term: ManagedTerminal): void {
  term.flushHandle = null;
  if (!term.pendingData) return;
  const data = term.pendingData;
  term.pendingData = "";
  send(IPC.PTY_DATA, { id: term.id, data, epoch: term.epoch, end: term.end });
}

function markOf(term: ManagedTerminal): PtyMark {
  return { epoch: term.epoch, end: term.end };
}

export function attachTerminal(id: string, since: unknown): PtyReplay | null {
  attachments.set(id, (attachments.get(id) ?? 0) + 1);
  const term = terminals.get(id);
  if (term) {
    const mark = markOf(term);
    const replay = replaySince(term.buffer, mark, isPtyMark(since) ? since : null);
    return { ...mark, ...replay, alive: !term.exited };
  }
  const disk = readBufferFile(id);
  if (!disk) return null;
  return { epoch: 0, end: disk.length, data: disk, reset: true, alive: false };
}

export function detachTerminal(id: string): void {
  const count = (attachments.get(id) ?? 0) - 1;
  if (count > 0) {
    attachments.set(id, count);
    return;
  }
  attachments.delete(id);
  const term = terminals.get(id);
  if (term) term.pendingData = "";
}

export function detachAllTerminals(): void {
  attachments.clear();
  for (const term of terminals.values()) term.pendingData = "";
}

function runtimeOf(term: ManagedTerminal): TerminalRuntime {
  return { startedAt: term.startedAt, port: term.port };
}

function sendRuntime(id: string, runtime: TerminalRuntime | null): void {
  send(IPC.TERMINAL_RUNTIME, { id, runtime });
}

export function getTerminalRuntimes(): Record<string, TerminalRuntime> {
  return Object.fromEntries(
    [...terminals.values()]
      .filter((term) => !term.exited)
      .map((term) => [term.id, runtimeOf(term)]),
  );
}

function setStatus(term: ManagedTerminal, status: TerminalStatus): void {
  if (term.status === status) return;
  term.status = status;
  try {
    terminalRepo.setStatus(term.id, status);
  } catch {
    // db may be closed at shutdown
  }
  send(IPC.TERMINAL_STATUS, { id: term.id, status });
}

export function spawnTerminal(opts: SpawnOptions): void {
  if (terminals.has(opts.id)) return;

  const useDefaultShell = !opts.command;
  const rawCmd = opts.command || defaultShell();
  const args =
    useDefaultShell && opts.args.length === 0 && process.platform !== "win32"
      ? ["-l", "-i"]
      : opts.args;
  const cols = opts.cols ?? 80;
  const rows = opts.rows ?? 24;

  const env = {
    ...process.env,
    LANG: process.env.LANG || "en_US.UTF-8",
    TERM: "xterm-256color",
    COLORTERM: "truecolor",
    FORCE_COLOR: "3",
    CLICOLOR: "1",
    CLICOLOR_FORCE: "1",
    PAGER: process.env.PAGER || "less -R",
    TERM_PROGRAM: "Nex",
    TERM_PROGRAM_VERSION: app.getVersion(),
    ...(opts.env ?? {}),
  } as Record<string, string>;

  delete env.PREFIX;
  delete env.npm_config_prefix;

  const cmd = resolveCommand(rawCmd, env.PATH ?? "");

  const pty = spawn(cmd, args, {
    name: "xterm-256color",
    cols,
    rows,
    cwd: opts.cwd,
    env,
  });

  let seededBuffer = "";
  if (opts.type === "shell") {
    const prev = readBufferFile(opts.id);
    if (prev) seededBuffer = prev + RESUME_DIVIDER;
  }

  const term: ManagedTerminal = {
    id: opts.id,
    type: opts.type,
    pty,
    buffer: seededBuffer,
    epoch: nextEpoch++,
    end: seededBuffer.length,
    cols,
    rows,
    exited: false,
    status: "idle",
    pendingData: "",
    flushHandle: null,
    diskDirty: false,
    diskFlushTimer: null,
    diskWriting: false,
    diskGeneration: 0,
    diskClosed: false,
    sessionTracker: null,
    statusDetector: null,
    portDetector: null,
    startedAt: Date.now(),
    port: null,
  };
  terminals.set(opts.id, term);
  sendRuntime(term.id, runtimeOf(term));

  if (opts.type === "shell") {
    term.portDetector = createPortDetector((port) => {
      term.port = port;
      sendRuntime(term.id, runtimeOf(term));
    });
  }

  if (opts.statusMarkers) {
    term.statusDetector = createStatusDetector(opts.statusMarkers, (status) =>
      setStatus(term, status),
    );
  }

  pty.onData((data) => {
    term.buffer = trimScrollback(term.buffer + data);
    term.end += data.length;
    if (attachments.has(term.id)) {
      term.pendingData += data;
      term.flushHandle ??= setImmediate(() => flushPending(term));
    }
    term.statusDetector?.push(data);
    term.portDetector?.push(data);
    scheduleDiskFlush(term);
  });

  pty.onExit(({ exitCode, signal }) => {
    term.exited = true;
    if (term.pendingData) flushPending(term);
    flushDiskSync(term);
    term.statusDetector?.stop();
    term.statusDetector = null;
    term.portDetector = null;
    term.port = null;
    setStatus(term, "idle");
    if (terminals.get(opts.id) === term) sendRuntime(opts.id, null);
    send(IPC.PTY_EXIT, { id: opts.id, exitCode, signal });
  });

  if (opts.runCommand) {
    const cmdToRun = opts.runCommand;
    setTimeout(() => {
      if (term.exited) return;
      term.pty.write(`${cmdToRun}\r`);
      try {
        terminalRepo.clearRunCommand(term.id);
      } catch {
        // db may be closed at shutdown
      }
    }, 200);
  }

  if (opts.trackerFactory) {
    term.sessionTracker = opts.trackerFactory();
  }
}

export function writeToTerminal(id: string, data: string): void {
  const term = terminals.get(id);
  if (!term || term.exited) return;
  term.pty.write(data);
}

export function resizeTerminal(id: string, cols: number, rows: number): void {
  const term = terminals.get(id);
  if (!term || term.exited) return;
  if (cols < 1 || rows < 1) return;
  if (cols === term.cols && rows === term.rows) return;
  try {
    term.pty.resize(cols, rows);
    term.cols = cols;
    term.rows = rows;
  } catch {
    // pty may have exited mid-call
  }
}

export function killTerminal(id: string): void {
  const term = terminals.get(id);
  if (term) {
    closeDisk(term);
    term.sessionTracker?.stop();
    term.sessionTracker = null;
    term.statusDetector?.stop();
    term.statusDetector = null;
    try {
      if (!term.exited) term.pty.kill();
    } catch {
      // already dead
    }
    terminals.delete(id);
    sendRuntime(id, null);
  }
  unlinkBufferFile(id);
}

export function getSnapshot(id: string): { data: string; alive: boolean; end: number } | null {
  const term = terminals.get(id);
  if (term) return { data: term.buffer, alive: !term.exited, end: term.end };
  const disk = readBufferFile(id);
  if (disk) return { data: disk, alive: false, end: disk.length };
  return null;
}

export function isAlive(id: string): boolean {
  const term = terminals.get(id);
  return !!term && !term.exited;
}

export function killAllTerminals(): void {
  for (const term of terminals.values()) {
    term.sessionTracker?.stop();
    term.sessionTracker = null;
    term.statusDetector?.stop();
    term.statusDetector = null;
    try {
      if (!term.exited) term.pty.kill();
    } catch {
      // already dead
    }
  }
  terminals.clear();
}

export function flushAllBuffers(): void {
  for (const term of terminals.values()) {
    flushDiskSync(term);
  }
}

export function sweepOrphanBuffers(validIds: Set<string>): void {
  const dir = bufferDir();
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const entry of entries) {
    if (entry.endsWith(".tmp")) removeQuietly(join(dir, entry));
    if (!entry.endsWith(".log")) continue;
    const id = entry.slice(0, -4);
    if (validIds.has(id)) continue;
    removeQuietly(join(dir, entry));
  }
}

export function deleteBufferFile(id: string): void {
  unlinkBufferFile(id);
}

import { spawn } from "child_process";
import { getNexDir } from "@native/paths";
import { memoryLayout, type MemoryLayout } from "@native/memory/layout";

const MAX_READS = 3;
const TIMEOUT_MS = 60_000;

export class KiokuError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const isKiokuError = (error: unknown, code: string) =>
  error instanceof KiokuError && error.code === code;

export function memoryPaths(): MemoryLayout {
  return memoryLayout(getNexDir());
}

export interface KiokuCall {
  cwd: string;
  write?: boolean;
  entry?: string;
  timeoutMs?: number;
  stale?: () => boolean;
}

interface Pending {
  write: boolean;
  run: () => Promise<void>;
}

const pending: Pending[] = [];
let reading = 0;
let writing = false;

function pump() {
  while (pending.length > 0) {
    const next = pending[0];
    if (writing) return;
    if (next.write ? reading > 0 : reading >= MAX_READS) return;
    pending.shift();
    if (next.write) writing = true;
    else reading++;
    void next.run().finally(() => {
      if (next.write) writing = false;
      else reading--;
      pump();
    });
  }
}

function execute(args: string[], call: KiokuCall): Promise<unknown> {
  const paths = memoryPaths();
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [call.entry ?? paths.entry, ...args, "--json"], {
      cwd: call.cwd,
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        KIOKU_HOME: paths.home,
        KIOKU_INSTALL_DIR: paths.installDir,
        KIOKU_BIN_DIR: paths.binDir,
        KIOKU_NO_SETUP: "1",
        NO_COLOR: "1",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new KiokuError("timeout", "kioku took too long"));
    }, call.timeoutMs ?? TIMEOUT_MS);
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (stderr += chunk));
    child.on("error", (error) => {
      clearTimeout(timer);
      reject(new KiokuError("spawn", error.message));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      let parsed: unknown = null;
      try {
        parsed = stdout.trim() ? JSON.parse(stdout) : null;
      } catch {
        parsed = null;
      }
      const error = (parsed as { error?: { code?: string; message?: string } } | null)?.error;
      if (code === 0 && parsed !== null && !error) {
        resolve(parsed);
        return;
      }
      reject(
        new KiokuError(
          error?.code ?? (code === 0 ? "output" : "failed"),
          error?.message ?? (stderr.trim() || `kioku exited with ${code}`),
        ),
      );
    });
  });
}

export function kioku<T = Record<string, unknown>>(args: string[], call: KiokuCall): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    pending.push({
      write: Boolean(call.write),
      run: async () => {
        if (call.stale?.()) {
          reject(new KiokuError("stale", "a newer call replaced this one"));
          return;
        }
        try {
          resolve((await execute(args, call)) as T);
        } catch (error) {
          reject(error);
        }
      },
    });
    pump();
  });
}

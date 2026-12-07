import { shell } from "electron";
import { refreshAllAgentSpawns } from "@native/agents/agent-runner";
import { registerSpawnSource, type SpawnSource } from "@native/agents/spawn-plan";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import type { Project, Workspace } from "@native/db/types";
import {
  brainExists,
  ensurePersonal,
  ensureProjectMemory,
  ensureWorkspaceMemory,
  folderOf,
  pageCount,
  projectMemoryName,
  workspaceMemoryName,
} from "@native/memory/brains";
import { memoryChanged, sendSetupProgress } from "@native/memory/events";
import { InstallError, installKioku, isInstalled, writeLauncher } from "@native/memory/install";
import {
  memoryEvents as journalMemoryEvents,
  startJournal,
  stopJournal,
} from "@native/memory/journal";
import { KiokuError, memoryPaths } from "@native/memory/kioku";
import { KIOKU_VERSION } from "@native/memory/layout";
import { errorCopy } from "@native/memory/page-map";
import { memoryContribution } from "@native/memory/memory-note";
import {
  applyPointer,
  pointerNames,
  sessionPointerFile,
  syncAllPointers,
  syncProjectPointers,
  syncWorkspacePointers,
} from "@native/memory/pointers";
import {
  readMemorySettings,
  setProjectTurnedOff,
  setWorkspaceTurnedOff,
  projectsTurnedOff,
  workspacesTurnedOff,
  writeMemorySettings,
} from "@native/memory/settings";
import type { MemoryEvent, MemoryStatus } from "@native/memory/types";

export { forgetMemory, getMemory, searchMemory } from "@native/memory/pages";

let setup: Promise<void> | null = null;
let setupError: string | null = null;
let unregisterSource: (() => void) | null = null;

const isReady = () => {
  const settings = readMemorySettings();
  return settings.enabled && Boolean(settings.personal) && isInstalled() && !setup;
};

const memorySource: SpawnSource = (context) => {
  const settings = readMemorySettings();
  if (!settings.enabled || !settings.personal || !isInstalled()) return null;
  const { session, codeProject, workspaceId } = context;
  const names = pointerNames({ workspaceId, codeProject });
  const file = sessionPointerFile({ ...context }, names);
  if (file) applyPointer(file);
  if (names.workspace && !brainExists(names.workspace)) {
    ensureWorkspaceMemory(workspaceId).catch((error) =>
      console.warn("Couldn't create a workspace memory:", error),
    );
  }
  if (codeProject && names.project && !brainExists(names.project)) {
    ensureProjectMemory(codeProject).catch((error) =>
      console.warn("Couldn't create a project memory:", error),
    );
  }
  return memoryContribution(
    memoryPaths(),
    {
      personal: settings.personal,
      workspace: session.kind === "folder" ? null : names.workspace,
      project: session.kind === "chat" && !codeProject ? null : names.project,
    },
    settings.ownMemory,
  );
};

async function ensureWorkspaces(): Promise<void> {
  const off = workspacesTurnedOff();
  for (const workspace of workspaceRepo.getAll()) {
    if (off.has(workspace.id)) continue;
    await ensureWorkspaceMemory(workspace.id).catch((error) =>
      console.warn("Couldn't create a workspace memory:", error),
    );
  }
  const projectsOff = projectsTurnedOff();
  for (const project of projectRepo.getAll()) {
    if (project.kind !== "code" || project.brain || projectsOff.has(project.id)) continue;
    await ensureProjectMemory(project).catch((error) =>
      console.warn("Couldn't create a project memory:", error),
    );
  }
}

function activate(): void {
  void writeLauncher().catch((error) => console.warn("Couldn't write the memory launcher:", error));
  startJournal();
  if (!unregisterSource) unregisterSource = registerSpawnSource("memory", memorySource);
  syncAllPointers(true);
  refreshAllAgentSpawns();
}

function deactivate(): void {
  unregisterSource?.();
  unregisterSource = null;
  stopJournal();
  syncAllPointers(false);
  refreshAllAgentSpawns();
}

export function initMemory(): void {
  if (!isReady()) return;
  activate();
  void ensureWorkspaces().then(() => {
    syncAllPointers(true);
    memoryChanged();
  });
}

function state(): MemoryStatus["state"] {
  const settings = readMemorySettings();
  if (setup) return "installing";
  if (!settings.enabled) return "off";
  if (setupError) return "failed";
  return isInstalled() && settings.personal ? "ready" : "missing";
}

export async function memoryStatus(): Promise<MemoryStatus> {
  const settings = readMemorySettings();
  const current = state();
  const base: MemoryStatus = {
    state: current,
    version: settings.version,
    error: current === "failed" ? setupError : null,
    ownMemory: settings.ownMemory,
    personal: null,
    workspaces: [],
    projects: [],
  };
  if (current !== "ready" || !settings.personal) return base;
  const shown = workspaceRepo.getAll().filter((workspace) => !workspace.archived);
  const shownIds = new Set(shown.map((workspace) => workspace.id));
  const projects = projectRepo
    .getAll()
    .filter((project) => project.kind === "code" && shownIds.has(project.workspaceId));
  const countOf = (name: string | null) => (name ? pageCount(name) : Promise.resolve(0));
  const [personalCount, workspaceCounts, projectCounts] = await Promise.all([
    pageCount(settings.personal),
    Promise.all(shown.map((workspace) => countOf(workspaceMemoryName(workspace)))),
    Promise.all(projects.map((project) => countOf(projectMemoryName(project)))),
  ]);
  return {
    ...base,
    personal: {
      name: settings.personal,
      count: personalCount,
      path: folderOf(settings.personal),
    },
    workspaces: shown.map((workspace, index) => ({
      workspaceId: workspace.id,
      name: workspaceMemoryName(workspace),
      count: workspaceCounts[index],
    })),
    projects: projects.map((project, index) => ({
      projectId: project.id,
      name: projectMemoryName(project),
      count: projectCounts[index],
    })),
  };
}

async function runSetup(): Promise<void> {
  setupError = null;
  try {
    const version =
      isInstalled() && readMemorySettings().version === KIOKU_VERSION
        ? KIOKU_VERSION
        : await installKioku(sendSetupProgress);
    sendSetupProgress({ step: "personal", detail: "Creating your memory…" });
    await ensurePersonal();
    writeMemorySettings({ version });
    await ensureWorkspaces();
    sendSetupProgress({ step: "done", detail: "Memory is ready" });
  } catch (error) {
    console.warn("Memory setup failed:", error);
    setupError =
      error instanceof InstallError
        ? error.message
        : "Nex couldn’t set up memory. Try again in a moment.";
    sendSetupProgress({ step: "failed", detail: setupError });
  }
}

export async function setupMemory(): Promise<MemoryStatus> {
  if (!setup) {
    writeMemorySettings({ enabled: true });
    setup = runSetup().finally(() => {
      setup = null;
      if (isReady()) activate();
      memoryChanged();
    });
    memoryChanged();
  }
  return memoryStatus();
}

export async function setMemoryEnabled(enabled: boolean): Promise<MemoryStatus> {
  writeMemorySettings({ enabled });
  if (!enabled) {
    setupError = null;
    deactivate();
  } else if (isReady()) {
    activate();
    void ensureWorkspaces().then(() => syncAllPointers(true));
  } else {
    return setupMemory();
  }
  memoryChanged();
  return memoryStatus();
}

export async function setClaudeOwnMemory(on: boolean): Promise<MemoryStatus> {
  writeMemorySettings({ ownMemory: on });
  refreshAllAgentSpawns();
  memoryChanged();
  return memoryStatus();
}

async function withCopy<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task();
  } catch (error) {
    console.warn("A memory change failed:", error);
    throw new Error(errorCopy(error instanceof KiokuError ? error.code : null));
  }
}

function afterToggle(sync: () => void) {
  if (readMemorySettings().enabled) sync();
  refreshAllAgentSpawns();
  memoryChanged();
}

export async function setProjectMemory(projectId: string, on: boolean): Promise<Project> {
  const project = projectRepo.getById(projectId);
  if (!project || project.kind !== "code") throw new Error(`Project not found: ${projectId}`);
  if (on && !isReady()) throw new Error("Memory isn’t set up yet");
  setProjectTurnedOff(projectId, !on);
  const brain = on ? await withCopy(() => ensureProjectMemory(project)) : null;
  if (on) await withCopy(() => ensureWorkspaceMemory(project.workspaceId));
  const updated = projectRepo.update(projectId, { brain });
  afterToggle(() => syncProjectPointers(updated));
  return updated;
}

export async function setWorkspaceMemory(workspaceId: string, on: boolean): Promise<Workspace> {
  if (!workspaceRepo.getById(workspaceId)) throw new Error(`Workspace not found: ${workspaceId}`);
  if (on && !isReady()) throw new Error("Memory isn’t set up yet");
  setWorkspaceTurnedOff(workspaceId, !on);
  if (on) await withCopy(() => ensureWorkspaceMemory(workspaceId));
  else workspaceRepo.update(workspaceId, { brain: null });
  afterToggle(() => syncWorkspacePointers(workspaceId));
  const workspace = workspaceRepo.getById(workspaceId);
  if (!workspace) throw new Error(`Workspace not found: ${workspaceId}`);
  return workspace;
}

export async function openMemoryFolder(name?: string): Promise<boolean> {
  const brain = name ?? readMemorySettings().personal;
  if (!brain || !brainExists(brain)) return false;
  return (await shell.openPath(folderOf(brain))) === "";
}

export function memoryEvents(sessionId: string): MemoryEvent[] {
  return isReady() ? journalMemoryEvents(sessionId) : [];
}

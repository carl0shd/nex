import { existsSync } from "fs";
import { mkdir } from "fs/promises";
import { userInfo } from "os";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import type { Project, Workspace } from "@native/db/types";
import { detectGh } from "@native/git/github";
import {
  ownerOf,
  personalBrainName,
  projectBrainName,
  sanitizeOwner,
  workspaceBrainName,
} from "@native/memory/brain-names";
import { isKiokuError, kioku, memoryPaths } from "@native/memory/kioku";
import { brainFolder } from "@native/memory/layout";
import {
  readMemorySettings,
  projectsTurnedOff,
  workspacesTurnedOff,
  writeMemorySettings,
} from "@native/memory/settings";
import type { MemorySource } from "@native/memory/types";

type Tier = "personal" | "team" | "project";

export const memoryOwner = () => ownerOf(readMemorySettings().personal);

export const folderOf = (brain: string) => brainFolder(memoryPaths(), brain);

export const brainExists = (brain: string) => existsSync(folderOf(brain));

async function homeDir(): Promise<string> {
  const { home } = memoryPaths();
  await mkdir(home, { recursive: true });
  return home;
}

async function localOwner(): Promise<string> {
  const gh = await detectGh().catch(() => null);
  if (gh?.login) return sanitizeOwner(gh.login);
  try {
    return sanitizeOwner(userInfo().username);
  } catch {
    return sanitizeOwner(null);
  }
}

async function createBrain(name: string, tier: Tier): Promise<void> {
  if (brainExists(name)) return;
  const args = ["brain", "create", name, ...(tier === "personal" ? [] : ["--tier", tier])];
  try {
    await kioku(args, { cwd: await homeDir(), write: true });
  } catch (error) {
    if (!isKiokuError(error, "brain_exists")) throw error;
  }
}

async function existingPersonal(): Promise<string | null> {
  const list = await kioku<{ brains?: { key?: string; personal?: boolean }[] }>(["brain", "list"], {
    cwd: await homeDir(),
  });
  return list.brains?.find((brain) => brain.personal && brain.key)?.key ?? null;
}

export async function ensurePersonal(): Promise<string> {
  const saved = readMemorySettings().personal;
  if (saved && brainExists(saved)) return saved;
  const name = saved ?? personalBrainName(await localOwner());
  try {
    await createBrain(name, "personal");
    writeMemorySettings({ personal: name });
    return name;
  } catch (error) {
    if (!isKiokuError(error, "personal_exists")) throw error;
    const existing = await existingPersonal();
    if (!existing) throw error;
    writeMemorySettings({ personal: existing });
    return existing;
  }
}

export function workspaceMemoryName(workspace: Workspace): string | null {
  if (workspace.kind === "personal") return null;
  if (workspace.brain) return workspace.brain;
  const owner = memoryOwner();
  if (!owner || workspacesTurnedOff().has(workspace.id)) return null;
  return workspaceBrainName(owner, workspace);
}

export function projectMemoryName(project: Project): string | null {
  if (project.kind !== "code") return null;
  if (project.brain) return project.brain;
  const owner = memoryOwner();
  if (!owner || projectsTurnedOff().has(project.id)) return null;
  return projectBrainName(owner, project);
}

export function plannedProjectName(project: Project): string | null {
  const owner = memoryOwner();
  return project.brain ?? (owner ? projectBrainName(owner, project) : null);
}

export async function ensureWorkspaceMemory(workspaceId: string): Promise<string | null> {
  const workspace = workspaceRepo.getById(workspaceId);
  const name = workspace ? workspaceMemoryName(workspace) : null;
  if (!workspace || !name) return null;
  await createBrain(name, "team");
  if (workspace.brain !== name) workspaceRepo.update(workspaceId, { brain: name });
  return name;
}

export async function ensureProjectMemory(project: Project): Promise<string> {
  const name = plannedProjectName(project);
  if (!name) throw new Error("Memory isn’t set up yet");
  await createBrain(name, "project");
  if (project.brain !== name) projectRepo.update(project.id, { brain: name });
  return name;
}

const counts = new Map<string, number>();
const counting = new Map<string, Promise<number>>();

export function forgetCount(brain?: string): void {
  if (brain) counts.delete(brain);
  else counts.clear();
}

export function pageCount(brain: string): Promise<number> {
  const known = counts.get(brain);
  if (known !== undefined) return Promise.resolve(known);
  if (!brainExists(brain)) return Promise.resolve(0);
  const running = counting.get(brain);
  if (running) return running;
  const next = kioku<{ total?: number }>(["page", "list", "--count"], { cwd: folderOf(brain) })
    .then((result) => {
      const total = typeof result.total === "number" ? result.total : 0;
      counts.set(brain, total);
      return total;
    })
    .catch(() => 0)
    .finally(() => counting.delete(brain));
  counting.set(brain, next);
  return next;
}

export function sourceOf(brain: string, tier: string | null = null): MemorySource {
  const owner = memoryOwner();
  if (brain === readMemorySettings().personal || tier === "personal") {
    return { layer: "personal", name: brain, label: "Personal" };
  }
  const workspace = workspaceRepo
    .getAll()
    .find((item) => item.brain === brain || (owner && workspaceBrainName(owner, item) === brain));
  if (workspace) return { layer: "workspace", name: brain, label: workspace.name };
  const project = projectRepo
    .getAll()
    .find((item) => item.brain === brain || (owner && projectBrainName(owner, item) === brain));
  if (project) return { layer: "project", name: brain, label: project.name };
  return tier === "team"
    ? { layer: "workspace", name: brain, label: "Workspace" }
    : { layer: "project", name: brain, label: "Project" };
}

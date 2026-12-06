import * as projectRepo from "@native/db/repositories/project.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import type { Project, Workspace } from "@native/db/types";
import type {
  MemoryEvent,
  MemoryHit,
  MemoryPage,
  MemoryRef,
  MemoryScope,
  MemoryStatus,
} from "@native/memory/types";

export function initMemory(): void {}

export async function memoryStatus(): Promise<MemoryStatus> {
  return {
    state: "off",
    version: null,
    error: null,
    ownMemory: true,
    personal: null,
    workspaces: [],
    projects: [],
  };
}

export function setupMemory(): Promise<MemoryStatus> {
  return memoryStatus();
}

export function setMemoryEnabled(_enabled: boolean): Promise<MemoryStatus> {
  return memoryStatus();
}

export function setClaudeOwnMemory(_on: boolean): Promise<MemoryStatus> {
  return memoryStatus();
}

export async function setProjectMemory(projectId: string, _on: boolean): Promise<Project> {
  const project = projectRepo.getById(projectId);
  if (!project) throw new Error(`Project not found: ${projectId}`);
  return project;
}

export async function setWorkspaceMemory(workspaceId: string, _on: boolean): Promise<Workspace> {
  const workspace = workspaceRepo.getById(workspaceId);
  if (!workspace) throw new Error(`Workspace not found: ${workspaceId}`);
  return workspace;
}

export async function searchMemory(_query: string, _scope?: MemoryScope): Promise<MemoryHit[]> {
  return [];
}

export async function getMemory(_ref: MemoryRef): Promise<MemoryPage | null> {
  return null;
}

export async function forgetMemory(_ref: MemoryRef): Promise<void> {}

export async function openMemoryFolder(_name?: string): Promise<boolean> {
  return false;
}

export function memoryEvents(_sessionId: string): MemoryEvent[] {
  return [];
}

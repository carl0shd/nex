import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { dirname, join } from "path";
import { chatScopeDir, chatsDir } from "@native/chats/paths";
import type { SessionPlace } from "@native/chats/session-place";
import * as projectRepo from "@native/db/repositories/project.repo";
import * as workspaceRepo from "@native/db/repositories/workspace.repo";
import type { Project } from "@native/db/types";
import { envInstance } from "@native/environments/instance";
import { plannedProjectName, projectMemoryName, workspaceMemoryName } from "@native/memory/brains";
import {
  chatPointer,
  folderPointer,
  pointerAction,
  sessionPointer,
  worktreesPointer,
  type PointerFile,
  type PointerNames,
} from "@native/memory/pointer-plan";

const NO_NAMES: PointerNames = { project: null, workspace: null };

function readText(path: string): string | null {
  try {
    return readFileSync(path, "utf8");
  } catch {
    return null;
  }
}

export function applyPointer(file: PointerFile): void {
  if (!envInstance().ownsProjectFiles && !file.path.startsWith(chatsDir())) return;
  try {
    const action = pointerAction(file, readText(file.path));
    if (action === "write" && file.content !== null) {
      mkdirSync(dirname(file.path), { recursive: true });
      writeFileSync(file.path, file.content);
    }
    if (action === "remove") rmSync(file.path, { force: true });
  } catch (error) {
    console.warn("Couldn't update a memory pointer:", error);
  }
}

function workspaceName(workspaceId: string): string | null {
  const workspace = workspaceRepo.getById(workspaceId);
  return workspace ? workspaceMemoryName(workspace) : null;
}

export function pointerNames(place: Pick<SessionPlace, "workspaceId" | "codeProject">) {
  return {
    project: place.codeProject ? projectMemoryName(place.codeProject) : null,
    workspace: workspaceName(place.workspaceId),
  };
}

export function sessionPointerFile(place: SessionPlace, names: PointerNames): PointerFile | null {
  const { session, codeProject, workspaceId } = place;
  return sessionPointer({
    kind: session.kind,
    workspaceId,
    codeProject,
    chatsDir: chatsDir(),
    names,
    projectBrain: (codeProject && plannedProjectName(codeProject)) ?? "",
  });
}

const isRepo = (project: Project) =>
  existsSync(join(project.path, ".git")) || existsSync(join(project.path, ".worktrees"));

function projectPointers(project: Project, names: PointerNames): PointerFile[] {
  const files: PointerFile[] = [];
  if (isRepo(project)) files.push(worktreesPointer(project.path, names));
  else {
    const planned = plannedProjectName(project);
    if (planned) files.push(folderPointer(project.path, planned, Boolean(names.project)));
  }
  if (existsSync(chatScopeDir(project.id))) {
    files.push(chatPointer(chatsDir(), project.id, names));
  }
  return files;
}

export function syncProjectPointers(project: Project, enabled = true): void {
  const names = enabled
    ? { project: projectMemoryName(project), workspace: workspaceName(project.workspaceId) }
    : NO_NAMES;
  for (const file of projectPointers(project, names)) applyPointer(file);
}

export function syncWorkspacePointers(workspaceId: string, enabled = true): void {
  for (const project of projectRepo.getByWorkspace(workspaceId)) {
    syncProjectPointers(project, enabled);
  }
  if (existsSync(chatScopeDir(workspaceId))) {
    const names = enabled ? { project: null, workspace: workspaceName(workspaceId) } : NO_NAMES;
    applyPointer(chatPointer(chatsDir(), workspaceId, names));
  }
}

export function syncAllPointers(enabled: boolean): void {
  for (const workspace of workspaceRepo.getAll()) syncWorkspacePointers(workspace.id, enabled);
}

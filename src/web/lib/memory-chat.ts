import type { MemoryHit, MemoryPage, MemoryStatus } from "@native/memory/types";
import type { Project, Workspace } from "@native/db/types";

export const lookupPrompt = (query: string) =>
  `Look up “${query.trim()}” in memory and tell me what you find.`;

const quote = (text: string) =>
  text
    .trim()
    .split("\n")
    .map((line) => (line ? `> ${line}` : ">"))
    .join("\n");

export function changePrompt(page: Pick<MemoryPage, "title" | "body" | "source" | "path">): string {
  const body = page.body.trim() ? `\n\n${quote(page.body)}` : "";
  return [
    `I want to change what you remember in “${page.title}” (${page.source.label} memory, ${page.path}).`,
    `It says:\n\n> **${page.title}**${body}`,
    "Ask me what should change, then update that memory.",
  ].join("\n\n");
}

export interface MemoryChatSource {
  status: MemoryStatus | null;
  projects: readonly Pick<Project, "id" | "workspaceId">[];
  workspaces: readonly Pick<Workspace, "id" | "archived">[];
  preferredWorkspaceId: string | null;
}

export function memoryChatPlace(
  hit: Pick<MemoryHit, "brain" | "source"> | null,
  source: MemoryChatSource,
): { workspaceId: string; projectId?: string } | null {
  if (hit?.source.layer === "project") {
    const entry = source.status?.projects.find((project) => project.name === hit.brain);
    const project = entry && source.projects.find((item) => item.id === entry.projectId);
    if (project) return { workspaceId: project.workspaceId, projectId: project.id };
  }
  if (hit?.source.layer === "workspace") {
    const entry = source.status?.workspaces.find((workspace) => workspace.name === hit.brain);
    if (entry) return { workspaceId: entry.workspaceId };
  }
  const shown = source.workspaces.filter((workspace) => !workspace.archived);
  const preferred = shown.find((workspace) => workspace.id === source.preferredWorkspaceId);
  const workspace = preferred ?? shown[0];
  return workspace ? { workspaceId: workspace.id } : null;
}

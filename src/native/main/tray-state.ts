import type { Project, Session, Workspace } from "@native/db/types";

export interface TrayItem {
  id: string;
  title: string;
}

export interface TrayState {
  waiting: TrayItem[];
  working: number;
}

const LABEL_MAX = 48;
export const WAITING_SHOWN = 8;

export function trayLabel(title: string): string {
  const line = title.trim().split("\n")[0] ?? "";
  return line.length > LABEL_MAX ? `${line.slice(0, LABEL_MAX - 1)}…` : line || "Untitled";
}

export function trayTooltip(state: TrayState): string {
  const waiting = state.waiting.length;
  if (waiting === 0) return "Nex";
  return waiting === 1 ? "Nex · 1 needs you" : `Nex · ${waiting} need you`;
}

export function trayState(input: {
  sessions: readonly Pick<
    Session,
    "id" | "title" | "name" | "projectId" | "runResult" | "runSeen"
  >[];
  projects: readonly Pick<Project, "id" | "workspaceId">[];
  workspaces: readonly Pick<Workspace, "id" | "archived">[];
  asking: readonly string[];
  running: readonly string[];
}): TrayState {
  const hidden = new Set(input.workspaces.filter((item) => item.archived).map((item) => item.id));
  const workspaceOf = new Map(input.projects.map((project) => [project.id, project.workspaceId]));
  const shown = input.sessions.filter(
    (session) => !hidden.has(workspaceOf.get(session.projectId) ?? ""),
  );
  const asking = new Set(input.asking);
  const running = new Set(input.running);
  return {
    waiting: shown
      .filter(
        (session) =>
          asking.has(session.id) || (session.runResult === "attention" && !session.runSeen),
      )
      .map((session) => ({ id: session.id, title: session.title || session.name })),
    working: shown.filter((session) => running.has(session.id)).length,
  };
}

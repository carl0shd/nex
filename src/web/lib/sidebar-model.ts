import type { Project, Session, Terminal, TerminalStatus, Workspace } from "@native/db/types";
import type { TaskEnvState } from "@native/environments/types";
import type {
  InboxGroups,
  SidebarTask,
  SidebarTaskStatus,
  SidebarWorkspace,
} from "@/components/sidebar/types";
import { workspaceIcon } from "@/lib/workspace-icons";
import { workspaceImageUrl } from "@/lib/workspace-image";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function shortAge(then: number, now: number): string {
  const elapsed = Math.max(now - then, 0);
  if (elapsed < MINUTE) return "now";
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)}m`;
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)}h`;
  return `${Math.floor(elapsed / DAY)}d`;
}

export function taskStatus(statuses: readonly (TerminalStatus | null)[]): SidebarTaskStatus {
  if (statuses.includes("waiting")) return "waiting";
  if (statuses.includes("running")) return "running";
  return "idle";
}

const bySortOrder = <T extends { sortOrder: number }>(a: T, b: T) => a.sortOrder - b.sortOrder;

export interface SidebarSource {
  workspaces: readonly Workspace[];
  projects: readonly Project[];
  generalProjects?: readonly Project[];
  sessions: readonly Session[];
  terminals: readonly Pick<Terminal, "sessionId" | "type" | "status">[];
  environments?: Readonly<Record<string, TaskEnvState>>;
}

export function sidebarEnv(env: TaskEnvState | undefined): SidebarTask["env"] {
  if (env?.status === "starting") return "starting";
  if (env?.status === "down" || env?.status === "failed") return "down";
  return undefined;
}

export function buildSidebar(source: SidebarSource): SidebarWorkspace[] {
  const agentStatuses = new Map<string, (TerminalStatus | null)[]>();
  for (const terminal of source.terminals) {
    if (terminal.type !== "agent") continue;
    agentStatuses.set(terminal.sessionId, [
      ...(agentStatuses.get(terminal.sessionId) ?? []),
      terminal.status,
    ]);
  }

  return source.workspaces
    .filter((workspace) => !workspace.archived)
    .toSorted(bySortOrder)
    .map((workspace) => ({
      id: workspace.id,
      name: workspace.name,
      color: workspace.color,
      image: workspaceImageUrl(workspace.customImage),
      icon: workspaceIcon(workspace.icon),
      expanded: !workspace.collapsed,
      projects: source.projects
        .filter((project) => project.workspaceId === workspace.id)
        .toSorted(bySortOrder)
        .map((project) => ({
          id: project.id,
          name: project.name,
          tasks: source.sessions
            .filter((session) => session.projectId === project.id && session.status !== "done")
            .toSorted(bySortOrder)
            .map((session) => {
              const status = taskStatus(agentStatuses.get(session.id) ?? []);
              const env = sidebarEnv(source.environments?.[session.id]);
              return {
                id: session.id,
                title: session.title || session.name,
                status,
                ...(env ? { env } : {}),
                ...(session.minimized ? { minimized: true } : {}),
                openedAt: Date.parse(session.lastOpened) || 0,
              };
            }),
        })),
    }));
}

export function shownSessions(
  source: Pick<SidebarSource, "workspaces" | "projects" | "generalProjects" | "sessions">,
): Session[] {
  const hidden = new Set(
    source.workspaces.filter((workspace) => workspace.archived).map((workspace) => workspace.id),
  );
  const projectsShown = new Set(
    [...source.projects, ...(source.generalProjects ?? [])]
      .filter((project) => !hidden.has(project.workspaceId))
      .map((project) => project.id),
  );
  return source.sessions.filter(
    (session) => session.status !== "done" && projectsShown.has(session.projectId),
  );
}

export const stripSessions = (
  source: Pick<SidebarSource, "workspaces" | "projects" | "generalProjects" | "sessions">,
) => shownSessions(source).filter((session) => !session.minimized);

export const IDLE_SHOWN = 8;

export function inboxGroups(workspaces: readonly SidebarWorkspace[]): InboxGroups {
  const tasks = workspaces.flatMap(({ projects, ...workspace }) => {
    const { id, name, color, image, icon } = workspace;
    return projects.flatMap((project) =>
      project.tasks.map((task) => ({
        ...task,
        workspace: { id, name, color, image, icon },
        project: project.name,
      })),
    );
  });
  const withStatus = (status: SidebarTaskStatus) => tasks.filter((task) => task.status === status);
  return {
    waiting: withStatus("waiting"),
    running: withStatus("running"),
    idle: withStatus("idle"),
  };
}

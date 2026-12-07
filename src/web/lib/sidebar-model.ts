import type {
  Project,
  SavedAgent,
  Session,
  Terminal,
  TerminalStatus,
  Workspace,
} from "@native/db/types";
import type { TaskEnvState } from "@native/environments/types";
import type {
  ArchivedChat,
  SavedAgentMark,
  SidebarAgent,
  SidebarEntry,
  SidebarSections,
  SidebarTask,
  SidebarTaskStatus,
  SidebarWorkspace,
  WorkspaceMark,
} from "@/components/sidebar/types";
import { isAutomatic, isChat } from "@/lib/session-place";
import { workspaceMark } from "@/lib/workspace-mark";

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
  personalWorkspace?: Workspace | null;
  projects: readonly Project[];
  generalProjects?: readonly Project[];
  sessions: readonly Session[];
  terminals: readonly Pick<Terminal, "sessionId" | "type" | "status">[];
  environments?: Readonly<Record<string, TaskEnvState>>;
}

export function sidebarEnv(env: TaskEnvState | undefined): SidebarTask["env"] {
  if (env?.status === "starting") return "starting";
  if (env?.status === "down" || env?.status === "failed") return "down";
  if (env?.status === "running") return "running";
  return undefined;
}

function agentStatusesOf(terminals: SidebarSource["terminals"]) {
  const statuses = new Map<string, (TerminalStatus | null)[]>();
  for (const terminal of terminals) {
    if (terminal.type !== "agent") continue;
    statuses.set(terminal.sessionId, [
      ...(statuses.get(terminal.sessionId) ?? []),
      terminal.status,
    ]);
  }
  return statuses;
}

export function buildSidebar(source: SidebarSource): SidebarWorkspace[] {
  const agentStatuses = agentStatusesOf(source.terminals);

  return source.workspaces
    .filter((workspace) => !workspace.archived)
    .toSorted(bySortOrder)
    .map((workspace) => ({
      ...workspaceMark(workspace),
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

type RunFields = Pick<Session, "runTrigger" | "runResult" | "runSeen">;

export const isQuietRun = (session: RunFields) =>
  isAutomatic(session) && session.runResult === "quiet" && !session.runSeen;

export const runAwaitsUser = (session: RunFields) =>
  isAutomatic(session) && session.runResult === "attention" && !session.runSeen;

export const stripSessions = (
  source: Pick<SidebarSource, "workspaces" | "projects" | "generalProjects" | "sessions">,
) => shownSessions(source).filter((session) => !session.minimized && !isQuietRun(session));

export const IDLE_SHOWN = 8;

export interface EntrySource extends SidebarSource {
  savedAgents?: readonly SavedAgent[];
  asking?: ReadonlySet<string>;
}

const agentMark = (agent: SavedAgent): SavedAgentMark => ({
  id: agent.id,
  name: agent.name,
  icon: agent.icon,
  color: agent.color,
});

const placesOf = (source: Pick<SidebarSource, "workspaces" | "personalWorkspace">) => [
  ...(source.personalWorkspace ? [source.personalWorkspace] : []),
  ...source.workspaces.filter((workspace) => !workspace.archived).toSorted(bySortOrder),
];

export function sidebarEntries(source: EntrySource): SidebarEntry[] {
  const agentStatuses = agentStatusesOf(source.terminals);
  const workspaces = placesOf(source);
  const workspaceOrder = new Map(workspaces.map((workspace, index) => [workspace.id, index]));
  const marks = new Map(workspaces.map((workspace) => [workspace.id, workspaceMark(workspace)]));
  const codeProjects = new Map(source.projects.map((project) => [project.id, project]));
  const owners = new Map(
    [...source.projects, ...(source.generalProjects ?? [])].map((project) => [
      project.id,
      project.workspaceId,
    ]),
  );
  const agents = new Map((source.savedAgents ?? []).map((agent) => [agent.id, agent]));

  return shownSessions(source)
    .flatMap((session) => {
      const workspaceId = owners.get(session.projectId);
      const workspace = workspaceId ? marks.get(workspaceId) : undefined;
      return workspace && workspaceId ? [{ session, workspace, workspaceId }] : [];
    })
    .toSorted(
      (a, b) =>
        (workspaceOrder.get(a.workspaceId) ?? 0) - (workspaceOrder.get(b.workspaceId) ?? 0) ||
        a.session.sortOrder - b.session.sortOrder,
    )
    .map(({ session, workspace }) => {
      const agent = session.savedAgentId ? agents.get(session.savedAgentId) : undefined;
      const waiting = source.asking?.has(session.id) || runAwaitsUser(session);
      const status = waiting ? "waiting" : taskStatus(agentStatuses.get(session.id) ?? []);
      const env = sidebarEnv(source.environments?.[session.id]);
      const automatic = isAutomatic(session);
      return {
        id: session.id,
        title: session.title || session.name,
        status,
        openedAt: Date.parse(session.lastOpened) || 0,
        kind: isChat(session) ? "chat" : "task",
        workspace,
        project: codeProjects.get(session.projectId)?.name ?? null,
        ...(env ? { env } : {}),
        ...(session.minimized ? { minimized: true } : {}),
        ...(agent ? { agent: agentMark(agent) } : {}),
        ...(automatic ? { automatic: true } : {}),
        ...(automatic && session.runLate ? { late: true } : {}),
        ...(agent && isQuietRun(session) ? { quiet: true } : {}),
      } satisfies SidebarEntry;
    });
}

export function sidebarSections(source: EntrySource): SidebarSections {
  const entries = sidebarEntries(source);
  const settled = entries.filter((entry) => entry.status !== "waiting");
  const workspaceOrder = new Map(
    source.workspaces.toSorted(bySortOrder).map((workspace, index) => [workspace.id, index]),
  );
  const marks = new Map(
    source.workspaces
      .filter((workspace) => !workspace.archived)
      .map((workspace) => [workspace.id, workspaceMark(workspace)]),
  );
  const agents = (source.savedAgents ?? [])
    .filter((agent) => marks.has(agent.workspaceId))
    .toSorted(
      (a, b) =>
        (workspaceOrder.get(a.workspaceId) ?? 0) - (workspaceOrder.get(b.workspaceId) ?? 0) ||
        a.sortOrder - b.sortOrder,
    )
    .map((agent): SidebarAgent => ({
      ...agentMark(agent),
      workspace: marks.get(agent.workspaceId) as WorkspaceMark,
      running: entries.some((entry) => entry.agent?.id === agent.id && entry.status === "running"),
      quiet: settled.filter((entry) => entry.quiet && entry.agent?.id === agent.id),
    }));
  const housed = new Set(agents.flatMap((agent) => agent.quiet.map((entry) => entry.id)));
  return {
    needsYou: entries.filter((entry) => entry.status === "waiting"),
    agents,
    chats: settled.filter((entry) => entry.kind === "chat" && !housed.has(entry.id)),
    tasks: settled.filter((entry) => entry.kind === "task"),
  };
}

export function collapseIdle<T extends Pick<SidebarTask, "status">>(
  entries: readonly T[],
  expanded: boolean,
): { shown: T[]; hidden: number } {
  const idle = entries.filter((entry) => entry.status === "idle").length;
  if (expanded || idle <= IDLE_SHOWN) return { shown: [...entries], hidden: 0 };
  const shown: T[] = [];
  let kept = 0;
  for (const entry of entries) {
    if (entry.status === "idle") {
      if (kept === IDLE_SHOWN) continue;
      kept += 1;
    }
    shown.push(entry);
  }
  return { shown, hidden: idle - IDLE_SHOWN };
}

export const ARCHIVED_SHOWN = 10;

export function archivedChats(
  source: Pick<SidebarSource, "workspaces" | "personalWorkspace" | "projects" | "generalProjects">,
  archived: readonly Session[],
): ArchivedChat[] {
  const marks = new Map(
    placesOf(source).map((workspace) => [workspace.id, workspaceMark(workspace)]),
  );
  const projects = new Map(
    [...source.projects, ...(source.generalProjects ?? [])].map((project) => [project.id, project]),
  );
  return archived
    .filter((session) => isChat(session))
    .flatMap((session) => {
      const project = projects.get(session.projectId);
      const workspace = project ? marks.get(project.workspaceId) : undefined;
      if (!project || !workspace) return [];
      return [
        {
          id: session.id,
          title: session.title || session.name,
          workspace,
          project: project.kind === "general" ? null : project.name,
          folder: session.worktreePath,
          archivedAt: session.archivedAt,
        },
      ];
    })
    .toSorted((a, b) => (b.archivedAt ?? "").localeCompare(a.archivedAt ?? ""));
}

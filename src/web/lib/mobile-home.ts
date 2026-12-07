import type { SidebarAgent, SidebarEntry, SidebarSections } from "@/components/sidebar/types";
import { shortAge } from "@/lib/sidebar-model";

export type MobileFilter = "all" | "tasks" | "chats" | "agents";

export interface MobileHomeOptions {
  workspaceId: string | null;
  filter: MobileFilter;
  query: string;
}

export interface MobileHome {
  needsYou: SidebarEntry[];
  tasks: SidebarEntry[];
  chats: SidebarEntry[];
  agents: SidebarAgent[];
}

export interface FilterCounts {
  all: number;
  tasks: number;
  chats: number;
  agents: number;
}

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();

function matches(query: string, ...fields: (string | null | undefined)[]): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold(fields.filter(Boolean).join(" "));
  return words.every((word) => haystack.includes(word));
}

const inPlace = (workspace: { id: string; personal?: boolean }, workspaceId: string | null) =>
  workspaceId === null || workspace.personal === true || workspace.id === workspaceId;

function entryShown(entry: SidebarEntry, options: MobileHomeOptions) {
  return (
    inPlace(entry.workspace, options.workspaceId) &&
    matches(options.query, entry.title, entry.project, entry.workspace.name, entry.agent?.name)
  );
}

function scoped(sections: SidebarSections, options: MobileHomeOptions): MobileHome {
  const entries = (list: readonly SidebarEntry[]) =>
    list.filter((entry) => entryShown(entry, options));
  return {
    needsYou: entries(sections.needsYou),
    tasks: entries(sections.tasks),
    chats: entries(sections.chats),
    agents: sections.agents.filter(
      (agent) =>
        inPlace(agent.workspace, options.workspaceId) && matches(options.query, agent.name),
    ),
  };
}

const ofKind = (kind: SidebarEntry["kind"]) => (entry: SidebarEntry) => entry.kind === kind;

export function filterCounts(sections: SidebarSections, options: MobileHomeOptions): FilterCounts {
  const home = scoped(sections, options);
  const tasks = home.tasks.length + home.needsYou.filter(ofKind("task")).length;
  const chats = home.chats.length + home.needsYou.filter(ofKind("chat")).length;
  return { all: tasks + chats, tasks, chats, agents: home.agents.length };
}

export function mobileHomeSections(
  sections: SidebarSections,
  options: MobileHomeOptions,
): MobileHome {
  const home = scoped(sections, options);
  switch (options.filter) {
    case "all":
      return home;
    case "tasks":
      return {
        needsYou: home.needsYou.filter(ofKind("task")),
        tasks: home.tasks,
        chats: [],
        agents: [],
      };
    case "chats":
      return {
        needsYou: home.needsYou.filter(ofKind("chat")),
        tasks: [],
        chats: home.chats,
        agents: [],
      };
    case "agents":
      return {
        needsYou: home.needsYou.filter((entry) => entry.agent),
        tasks: [],
        chats: [],
        agents: home.agents,
      };
  }
}

export interface RowWaiting {
  tool: string | null;
  title: string | null;
  subject: string | null;
}

export interface RowMeta {
  parts: string[];
  code?: string;
}

const CODE_TOOLS = new Set(["Bash"]);

export function waitingLine(
  { tool, title }: Pick<RowWaiting, "tool" | "title">,
  automatic = false,
): string {
  if (tool === "AskUserQuestion") return "has a question";
  if (tool === "ExitPlanMode") return "has a plan for you";
  if (title) return title.replace(/^Claude\s+/, "");
  return automatic ? "found something" : "needs you";
}

export function rowMeta(
  entry: SidebarEntry,
  context: { branch?: string; waiting?: RowWaiting; now: number },
): RowMeta {
  const place = entry.agent?.name ?? entry.project ?? entry.workspace.name;
  if (entry.status === "waiting") {
    const waiting = context.waiting ?? { tool: null, title: null, subject: null };
    if (waiting.tool && CODE_TOOLS.has(waiting.tool) && waiting.subject) {
      return { parts: [place, "wants to run"], code: waiting.subject };
    }
    return { parts: [place, waitingLine(waiting, entry.automatic)] };
  }
  const branch = entry.kind === "task" && context.branch ? [context.branch] : [];
  const age =
    entry.status === "idle" && entry.openedAt > 0 ? [shortAge(entry.openedAt, context.now)] : [];
  return { parts: [place, ...branch, ...age] };
}

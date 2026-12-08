import type { WorkspaceIconName } from "@/lib/workspace-icons";

export type SidebarTaskStatus = "running" | "waiting" | "idle";

export type SidebarTask = {
  id: string;
  title: string;
  status: SidebarTaskStatus;
  openedAt: number;
  env?: "starting" | "running" | "down";
  minimized?: boolean;
};

export type SidebarProject = { id?: string; name: string; tasks: SidebarTask[] };

export type SidebarWorkspace = {
  id: string;
  name: string;
  color: string;
  image?: string;
  icon?: WorkspaceIconName;
  projects: SidebarProject[];
  expanded: boolean;
};

export type WorkspaceMark = Pick<SidebarWorkspace, "id" | "name" | "color" | "image" | "icon"> & {
  personal?: boolean;
};

export type SavedAgentMark = { id: string; name: string; icon: string; color: string };

export type SidebarEntryKind = "task" | "chat";

export type SidebarEntry = SidebarTask & {
  kind: SidebarEntryKind;
  branched?: boolean;
  workspace: WorkspaceMark;
  project: string | null;
  agent?: SavedAgentMark;
  automatic?: boolean;
  late?: boolean;
  quiet?: boolean;
};

export type SidebarAgent = SavedAgentMark & {
  workspace: WorkspaceMark;
  running: boolean;
  quiet: SidebarEntry[];
};

export type ArchivedChat = {
  id: string;
  title: string;
  workspace: WorkspaceMark;
  project: string | null;
  folder: string;
  archivedAt: string | null;
};

export type SidebarSections = {
  needsYou: SidebarEntry[];
  agents: SidebarAgent[];
  conversations: SidebarEntry[];
  archived?: ArchivedChat[];
};

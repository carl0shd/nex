import type { WorkspaceIconName } from "@/lib/workspace-icons";

export type SidebarTaskStatus = "running" | "waiting" | "idle";

export type SidebarTask = {
  id: string;
  title: string;
  status: SidebarTaskStatus;
  openedAt: number;
  env?: "starting" | "down";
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

export type InboxTask = SidebarTask & {
  workspace: Pick<SidebarWorkspace, "id" | "name" | "color" | "image" | "icon">;
  project: string;
};

export type InboxGroups = Record<SidebarTaskStatus, InboxTask[]>;

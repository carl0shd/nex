import { useState } from "react";
import { Folder } from "lucide-react";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { AddProjectRow } from "@/components/sidebar/add-project-row";
import { ProjectRow } from "@/components/sidebar/project-row";
import { WorkspaceHeader, type WorkspaceLookChange } from "@/components/sidebar/workspace-header";
import type { SidebarWorkspace } from "@/components/sidebar/types";
import { cn } from "@/lib/utils";

export interface ProjectActions {
  onAddProject?: (workspaceId: string) => void;
  onDropProject?: (workspaceId: string, file: File) => void;
  onToggleWorkspace?: (workspaceId: string) => void;
  onNewTaskInProject?: (projectId: string) => void;
  onOpenProjectInFinder?: (projectId: string) => void;
  onRemoveProject?: (projectId: string) => void;
  onEditProject?: (projectId: string) => void;
  onRenameWorkspace?: (workspaceId: string, name: string) => void;
  onWorkspaceLookChange?: (workspaceId: string, look: WorkspaceLookChange) => void;
  onHideWorkspace?: (workspaceId: string) => void;
  onRemoveWorkspace?: (workspaceId: string) => void;
}

function ProjectsPanel({
  workspaces,
  actions,
  onDone,
}: {
  workspaces: SidebarWorkspace[];
  actions: ProjectActions;
  onDone: () => void;
}) {
  const closing =
    <T extends unknown[]>(action?: (...args: T) => void) =>
    (...args: T) => {
      onDone();
      action?.(...args);
    };
  const forProject = (action: ((id: string) => void) | undefined, id: string | undefined) =>
    action && id ? closing(() => action(id)) : undefined;

  return (
    <div
      role="dialog"
      aria-label="Projects"
      className="enter-pop quiet-scroll flex max-h-[min(560px,70vh)] w-[280px] flex-col gap-1 overflow-y-auto rounded-menu bg-surface-raised py-2 pl-2 shadow-overlay [scrollbar-gutter:stable]"
      style={{ transformOrigin: "bottom left" }}
    >
      {workspaces.length === 0 && (
        <span className="px-2 py-1.5 text-xs text-ink-4">No workspaces yet</span>
      )}
      {workspaces.map((workspace) => (
        <div key={workspace.id} className="flex flex-col">
          <WorkspaceHeader
            workspace={workspace}
            onToggle={() => actions.onToggleWorkspace?.(workspace.id)}
            onAddProject={
              actions.onAddProject && closing(() => actions.onAddProject?.(workspace.id))
            }
            onRename={
              actions.onRenameWorkspace &&
              ((name) => actions.onRenameWorkspace?.(workspace.id, name))
            }
            onLookChange={
              actions.onWorkspaceLookChange &&
              ((look) => actions.onWorkspaceLookChange?.(workspace.id, look))
            }
            onHide={actions.onHideWorkspace && (() => actions.onHideWorkspace?.(workspace.id))}
            onRemove={
              actions.onRemoveWorkspace && closing(() => actions.onRemoveWorkspace?.(workspace.id))
            }
          />
          {workspace.expanded &&
            workspace.projects.map((project) => (
              <ProjectRow
                key={project.id ?? project.name}
                project={project}
                onNewTask={closing(() => actions.onNewTaskInProject?.(project.id ?? project.name))}
                onOpenInFinder={forProject(actions.onOpenProjectInFinder, project.id)}
                onRemove={forProject(actions.onRemoveProject, project.id)}
                onEdit={forProject(actions.onEditProject, project.id)}
              />
            ))}
          {workspace.expanded && workspace.projects.length === 0 && (
            <AddProjectRow
              onClick={closing(() => actions.onAddProject?.(workspace.id))}
              onDropFolder={
                actions.onDropProject &&
                closing((file: File) => actions.onDropProject?.(workspace.id, file))
              }
            />
          )}
        </div>
      ))}
    </div>
  );
}

export function ProjectsPopover({
  workspaces,
  actions,
  compact = false,
}: {
  workspaces: SidebarWorkspace[];
  actions: ProjectActions;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const projectCount = workspaces.reduce((sum, workspace) => sum + workspace.projects.length, 0);
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={setOpen}
      strategy="fixed"
      side={compact ? "right" : "top"}
      className={compact ? undefined : "w-full"}
      trigger={
        compact ? (
          <button
            type="button"
            aria-label="Projects"
            title={`Projects · ${projectCount}`}
            aria-expanded={open}
            onClick={() => setOpen((shown) => !shown)}
            className={cn(
              "interactive press flex size-9 cursor-pointer items-center justify-center rounded-[9px] select-none",
              open ? "bg-hover-2 text-ink" : "text-ink-3 hover:bg-hover",
            )}
          >
            <Folder width={15} height={15} strokeWidth={2} />
          </button>
        ) : (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((shown) => !shown)}
            className={cn(
              "interactive press-wide flex h-[30px] w-full cursor-pointer items-center gap-2 rounded-control px-2 text-xs font-medium select-none",
              open ? "bg-hover-2 text-ink" : "text-ink-3 hover:bg-hover",
            )}
          >
            <Folder width={13} height={13} strokeWidth={2} />
            Projects
            <span className="ml-auto font-normal text-ink-4 tabular-nums">{projectCount}</span>
          </button>
        )
      }
    >
      <ProjectsPanel workspaces={workspaces} actions={actions} onDone={() => setOpen(false)} />
    </AnchoredPopover>
  );
}

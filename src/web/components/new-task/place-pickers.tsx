import { House, MessageSquare } from "lucide-react";
import { WorkspaceMonogram } from "@/components/atoms/entity-chip";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/primitives/menu";
import type { WorkspaceIconName } from "@/lib/workspace-icons";

export interface PlaceWorkspace {
  id: string;
  name: string;
  color: string;
  image?: string;
  icon?: WorkspaceIconName;
}

export interface NewTaskProject {
  id: string;
  name: string;
  path?: string;
  workspace: PlaceWorkspace;
}

export type PlaceChoice = { project: string | null; workspace: string };

export const PERSONAL_PLACE = "personal";

export function ProjectPicker({
  projects,
  workspaces: allWorkspaces = [],
  value,
  onChange,
}: {
  projects: readonly NewTaskProject[];
  workspaces?: readonly PlaceWorkspace[];
  value: PlaceChoice;
  onChange: (choice: PlaceChoice) => void;
}) {
  const workspaces = [
    ...new Map(
      [...allWorkspaces, ...projects.map((project) => project.workspace)].map((workspace) => [
        workspace.id,
        workspace,
      ]),
    ).values(),
  ];
  const chattable = new Set(allWorkspaces.map((workspace) => workspace.id));
  return (
    <Menu width={260} maxHeight={340}>
      <MenuItem
        icon={House}
        checked={value.project === null && value.workspace === PERSONAL_PLACE}
        onSelect={() => onChange({ project: null, workspace: PERSONAL_PLACE })}
      >
        Personal
      </MenuItem>
      {workspaces.length > 0 && <MenuSeparator />}
      {workspaces.map((workspace) => (
        <div key={workspace.id} className="flex flex-col gap-0.5">
          <MenuLabel>{workspace.name}</MenuLabel>
          {chattable.has(workspace.id) && (
            <MenuItem
              icon={MessageSquare}
              checked={value.project === null && value.workspace === workspace.id}
              onSelect={() => onChange({ project: null, workspace: workspace.id })}
            >
              No project
            </MenuItem>
          )}
          {projects
            .filter((project) => project.workspace.id === workspace.id)
            .map((project) => (
              <MenuItem
                key={project.id}
                checked={project.id === value.project}
                onSelect={() => onChange({ project: project.id, workspace: workspace.id })}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <WorkspaceMonogram workspace={workspace} />
                  <span title={project.name} className="truncate">
                    {project.name}
                  </span>
                </span>
              </MenuItem>
            ))}
        </div>
      ))}
    </Menu>
  );
}

import { useState } from "react";
import { House, MessageSquare, Search } from "lucide-react";
import { WorkspaceMonogram } from "@/components/atoms/entity-chip";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/primitives/menu";
import { VirtualMenu } from "@/components/primitives/virtual-menu";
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
  branches: string[];
  branchPrefix?: string;
  environment?: boolean;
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
  const withProjects = workspaces.filter((workspace) =>
    projects.some((project) => project.workspace.id === workspace.id),
  );
  return (
    <Menu width={260} maxHeight={340}>
      <MenuItem
        icon={House}
        checked={value.project === null && value.workspace === PERSONAL_PLACE}
        onSelect={() => onChange({ project: null, workspace: PERSONAL_PLACE })}
      >
        Personal
      </MenuItem>
      {allWorkspaces.length > 0 && <MenuSeparator />}
      {allWorkspaces.map((workspace) => (
        <MenuItem
          key={workspace.id}
          icon={MessageSquare}
          checked={value.project === null && value.workspace === workspace.id}
          meta={allWorkspaces.length > 1 ? workspace.name : undefined}
          onSelect={() => onChange({ project: null, workspace: workspace.id })}
        >
          No project
        </MenuItem>
      ))}
      {allWorkspaces.length > 0 && withProjects.length > 0 && <MenuSeparator />}
      {withProjects.map((workspace) => (
        <div key={workspace.id} className="flex flex-col gap-0.5">
          <MenuLabel>{workspace.name}</MenuLabel>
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

export function BranchPicker({
  branches,
  value,
  onChange,
}: {
  branches: readonly string[];
  value: string;
  onChange: (branch: string) => void;
}) {
  const [query, setQuery] = useState("");
  const shown = branches.filter((branch) => branch.toLowerCase().includes(query.toLowerCase()));
  return (
    <VirtualMenu
      width={260}
      maxHeight={296}
      items={shown}
      itemKey={(branch) => branch}
      selectedIndex={shown.indexOf(value)}
      header={
        <label className="mb-1 flex h-8 items-center gap-2 border-b border-line px-2.5 text-xs text-ink-4">
          <Search width={12} height={12} strokeWidth={2} />
          <input
            autoFocus
            aria-label="Search branches"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Base branch"
            className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-4"
          />
        </label>
      }
      empty={
        <span className="truncate px-2.5 py-2 text-xs text-ink-4">
          {branches.length === 0 ? "This project isn’t a git repo" : `No branch matches “${query}”`}
        </span>
      }
      renderItem={(branch) => (
        <MenuItem checked={branch === value} onSelect={() => onChange(branch)}>
          <span title={branch} className="truncate">
            {branch}
          </span>
        </MenuItem>
      )}
    />
  );
}

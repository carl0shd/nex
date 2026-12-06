import { Switch } from "@/components/atoms/switch";

export function ProjectMemoryEditor({
  project,
  workspace,
  on,
  onChange,
}: {
  project: string;
  workspace: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex min-w-0 text-sm text-ink">
          <span className="shrink-0">Keep a memory for&nbsp;</span>
          <span title={project} className="truncate">
            {project}
          </span>
        </span>
        <span className="text-2xs leading-4 text-ink-4">
          Claude saves what it learns here and reads it in every task and chat of this project,
          along with the {workspace} and Personal memories.
        </span>
      </span>
      <Switch size="sm" label="Project memory" checked={on} onChange={onChange} />
    </div>
  );
}

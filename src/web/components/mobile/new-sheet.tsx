import { useState } from "react";
import { House } from "lucide-react";
import type { SavedAgent } from "@native/db/types";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import { Button } from "@/components/atoms/button";
import { WorkspaceMonogram } from "@/components/atoms/entity-chip";
import { SegmentedControl } from "@/components/atoms/segmented-control";
import { Spinner } from "@/components/atoms/spinner";
import { DetailsEditor } from "@/components/new-task/details-editor";
import { PERSONAL_PLACE } from "@/components/new-task/place-pickers";
import { TaskFieldPills } from "@/components/new-task/task-field-pills";
import { BottomSheet } from "@/components/primitives/bottom-sheet";
import { Menu, MenuItem } from "@/components/primitives/menu";
import {
  useTaskFields,
  type NewKind,
  type NewTaskDraft,
  type TaskFieldOptions,
  type TaskFields,
} from "@/hooks/use-task-fields";
import { cn } from "@/lib/utils";

type SheetKind = NewKind | "agent";

const KIND_LABELS: Record<SheetKind, string> = { task: "Task", chat: "Chat", agent: "Agent" };

function AgentRows({
  agents,
  selected,
  onSelect,
}: {
  agents: readonly SavedAgent[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <Menu className="-mx-1">
      {agents.map((agent) => (
        <MenuItem
          key={agent.id}
          checked={selected === agent.id}
          onSelect={() => onSelect(agent.id)}
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <SavedAgentTile icon={agent.icon} color={agent.color} size={22} />
            <span className="truncate" title={agent.name}>
              {agent.name}
            </span>
          </span>
        </MenuItem>
      ))}
    </Menu>
  );
}

function SheetTitle({ fields }: { fields: TaskFields }) {
  const place = fields.workspaces.find((item) => item.id === fields.workspace);
  if (!place) {
    return fields.workspace === PERSONAL_PLACE ? (
      <span className="flex items-center gap-2">
        <House width={16} height={16} strokeWidth={2} className="text-ink-3" />
        Personal
      </span>
    ) : null;
  }
  return (
    <span className="flex min-w-0 items-center gap-2">
      <WorkspaceMonogram workspace={place} size="sm" />
      <span className="truncate" title={place.name}>
        {place.name}
      </span>
    </span>
  );
}

function NewSheetBody({
  starting,
  startStep,
  onStart,
  ...options
}: TaskFieldOptions & {
  starting: boolean;
  startStep: string | null;
  onStart: (draft: NewTaskDraft) => void;
}) {
  const fields = useTaskFields(options);
  const [message, setMessage] = useState("");
  const [pickingAgent, setPickingAgent] = useState(Boolean(options.defaultSavedAgent));
  const agents = fields.savedAgents.filter((agent) => agent.workspaceId === fields.workspace);
  const kind: SheetKind = pickingAgent ? "agent" : fields.kind;
  const kinds: SheetKind[] = [
    ...(fields.canStartTask ? (["task"] as const) : []),
    "chat",
    ...(agents.length > 0 || pickingAgent ? (["agent"] as const) : []),
  ];
  const ready =
    message.trim().length > 0 && fields.ready && !starting && (!pickingAgent || fields.savedAgent);

  const chooseKind = (next: SheetKind) => {
    if (next === "agent") return setPickingAgent(true);
    setPickingAgent(false);
    if (fields.savedAgent) fields.setAgent(fields.agent);
    fields.setKind(next);
  };

  return (
    <div className="flex flex-col gap-3 px-2 pt-1">
      <h2 className="flex min-h-8 items-center text-md font-semibold text-ink">
        <SheetTitle fields={fields} />
      </h2>
      <div className="flex min-h-7 items-center gap-2">
        <SegmentedControl options={kinds} labels={KIND_LABELS} value={kind} onChange={chooseKind} />
        {starting && startStep && (
          <span
            key={startStep}
            className="enter-fade ml-auto flex min-w-0 items-center gap-2 text-xs text-ink-3"
          >
            <Spinner />
            <span className="truncate" title={startStep}>
              {startStep}
            </span>
          </span>
        )}
      </div>
      {pickingAgent && (
        <AgentRows
          agents={agents}
          selected={fields.savedAgent}
          onSelect={fields.chooseSavedAgent}
        />
      )}
      <DetailsEditor
        variant="message"
        label="Message"
        placeholder="What should Claude do?"
        files={fields.files}
        disabled={starting}
        onChange={setMessage}
        className={cn(
          "[--editor-min-height:96px]",
          !message && "text-lg leading-6 font-semibold tracking-[-0.01em]",
        )}
      />
      <div className="-mx-4 flex min-w-0 items-center gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] *:shrink-0">
        <TaskFieldPills
          fields={fields}
          disabled={starting}
          worktreeToggle={false}
          presentation="sheet"
        />
      </div>
      <Button
        variant="primary"
        size="touch"
        disabled={!ready}
        aria-busy={starting}
        onClick={() => onStart(fields.draft(message))}
        className="mt-1 w-full"
      >
        {starting ? "Starting…" : fields.startsTask ? "Start task" : "Start chat"}
      </Button>
    </div>
  );
}

export function NewSheet({
  open,
  onOpenChange,
  starting,
  startStep,
  onStart,
  ...options
}: TaskFieldOptions & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  starting: boolean;
  startStep: string | null;
  onStart: (draft: NewTaskDraft) => void;
}) {
  return (
    <BottomSheet open={open} onOpenChange={(next) => !starting && onOpenChange(next)}>
      <NewSheetBody {...options} starting={starting} startStep={startStep} onStart={onStart} />
    </BottomSheet>
  );
}

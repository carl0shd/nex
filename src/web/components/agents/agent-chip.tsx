import { useState, type ComponentType } from "react";
import { Clock, Folder, Pencil, Plug, Sparkles } from "lucide-react";
import type { AgentSchedule, SavedAgent } from "@native/db/types";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import { EFFORT_LABEL, type Effort } from "@/components/composer/effort";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { SessionChip } from "@/components/session/session-chip";
import { PopoverRow, PopoverSeparator, SessionPopover } from "@/components/session/session-popover";
import { useAgentModels } from "@/hooks/use-agent-models";
import { ruleText } from "@/lib/agent-form";
import { PERMISSION_LABEL, type PermissionMode } from "@/lib/permission-modes";
import { useAgentDialogStore } from "@/stores/agent-dialog.store";
import { usePreferencesStore } from "@/stores/preferences.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

type RowIcon = ComponentType<{ width?: number; height?: number; strokeWidth?: number }>;

function DetailIcon({ icon: Icon }: { icon: RowIcon }) {
  return <Icon width={13} height={13} strokeWidth={2} />;
}

function EditAgentRow({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      data-menu-row
      onClick={onClick}
      className="interactive press-wide relative flex h-[30px] w-full cursor-pointer items-center gap-2.5 text-left text-sm text-ink select-none"
    >
      <span className="flex w-5 justify-center text-ink-3">
        <DetailIcon icon={Pencil} />
      </span>
      Edit agent
    </button>
  );
}

function AgentDetails({
  agent,
  schedules,
  onEdit,
}: {
  agent: SavedAgent;
  schedules: readonly AgentSchedule[];
  onEdit: () => void;
}) {
  const models = useAgentModels();
  const prefs = usePreferencesStore((s) => s.prefs);
  const project = useWorkspaceStore((s) => s.projects.find((item) => item.id === agent.projectId));
  const model = agent.model || prefs.model;
  const effort = (agent.effort || prefs.effort) as Effort;
  const mode = (agent.mode || prefs.permissions) as PermissionMode;
  const runs = schedules.filter((schedule) => schedule.enabled).map((item) => ruleText(item.rule));
  const connectors =
    agent.mcpServers === null
      ? "Every connector"
      : agent.mcpServers.length
        ? agent.mcpServers.join(", ")
        : "No connectors";
  return (
    <SessionPopover title={agent.name} meta="Agent">
      {agent.instructions && (
        <p className="m-0 line-clamp-4 pt-1 pb-2 text-xs leading-[18px] whitespace-pre-wrap text-ink-2">
          {agent.instructions}
        </p>
      )}
      <PopoverRow
        leading={<DetailIcon icon={Sparkles} />}
        label={[
          models.find((option) => option.id === model)?.name ?? model,
          effort && (EFFORT_LABEL[effort] ?? effort),
          PERMISSION_LABEL[mode] ?? mode,
        ]
          .filter(Boolean)
          .join(" · ")}
      />
      <PopoverRow leading={<DetailIcon icon={Plug} />} label={connectors} />
      <PopoverRow leading={<DetailIcon icon={Folder} />} label={project?.name ?? "No project"} />
      <PopoverRow
        leading={<DetailIcon icon={Clock} />}
        label={runs.length ? `Also runs ${runs.join(", ")}` : "Runs when you start it"}
      />
      <PopoverSeparator />
      <EditAgentRow onClick={onEdit} />
    </SessionPopover>
  );
}

export function AgentChip({ sessionId }: { sessionId: string }) {
  const savedAgentId = useWorkspaceStore(
    (s) => s.sessions.find((session) => session.id === sessionId)?.savedAgentId ?? null,
  );
  const agent = useSavedAgentsStore((s) => s.agents.find((item) => item.id === savedAgentId));
  const schedules = useSavedAgentsStore((s) => s.schedules);
  const edit = useAgentDialogStore((s) => s.edit);
  const [open, setOpen] = useState(false);
  if (!agent) return null;
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={setOpen}
      side="bottom"
      align="end"
      strategy="fixed"
      trigger={
        <SessionChip open={open} onClick={() => setOpen((next) => !next)}>
          <SavedAgentTile icon={agent.icon} color={agent.color} className="-ml-1" />
          <span title={agent.name} className="max-w-[160px] truncate">
            {agent.name}
          </span>
        </SessionChip>
      }
    >
      <AgentDetails
        agent={agent}
        schedules={schedules.filter((schedule) => schedule.agentId === agent.id)}
        onEdit={() => {
          setOpen(false);
          edit(agent.id);
        }}
      />
    </AnchoredPopover>
  );
}

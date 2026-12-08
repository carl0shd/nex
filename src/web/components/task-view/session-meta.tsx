import type { ReactNode } from "react";
import { Clock, GitBranch } from "lucide-react";
import type { Workspace } from "@native/db/types";
import { WorkspaceMonogram } from "@/components/atoms/entity-chip";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import type { AutomaticRun } from "@/components/task/task-header";
import { workspaceMark } from "@/lib/workspace-mark";

export interface ParentLink {
  title: string;
  closed: boolean;
  open?: () => void;
}

function Separator({ children }: { children: ReactNode }) {
  return <span className="shrink-0 text-ink-6">{children}</span>;
}

function Name({ children }: { children: string }) {
  return (
    <span title={children} className="min-w-0 truncate">
      {children}
    </span>
  );
}

function CostMeta({ cost, noun }: { cost?: string; noun: string }) {
  if (!cost) return null;
  return (
    <>
      <Separator>·</Separator>
      <span title={`Spent on this ${noun}`} className="shrink-0 tabular-nums">
        {cost}
      </span>
    </>
  );
}

function WorkspaceBadge({ workspace }: { workspace: Workspace }) {
  return <WorkspaceMonogram workspace={workspaceMark(workspace)} size="xs" />;
}

function ParentMeta({ parent }: { parent: ParentLink }) {
  return (
    <>
      <Separator>·</Separator>
      {parent.open ? (
        <button
          type="button"
          title={parent.closed ? `Reopen ${parent.title}` : `Open ${parent.title}`}
          onClick={parent.open}
          className="interactive press min-w-0 cursor-pointer truncate rounded-chip select-none hover:text-ink-2"
        >
          from {parent.title}
          {parent.closed && " · closed"}
        </button>
      ) : (
        <span title={parent.title} className="min-w-0 truncate">
          from {parent.title} · closed
        </span>
      )}
    </>
  );
}

interface SavedAgentMark {
  name: string;
  icon: string;
  color: string;
}

function AgentMeta({ agent }: { agent: SavedAgentMark }) {
  return (
    <>
      <SavedAgentTile icon={agent.icon} color={agent.color} />
      <Name>{agent.name}</Name>
      <Separator>/</Separator>
    </>
  );
}

function AutomaticMeta({ automatic }: { automatic: AutomaticRun }) {
  return (
    <span
      title={automatic === "late" ? "Automatic run, late" : "Automatic run"}
      className="flex shrink-0 items-center gap-1"
    >
      <Separator>·</Separator>
      <Clock width={11} height={11} strokeWidth={2.25} />
      {automatic === "late" && <span>late</span>}
    </span>
  );
}

export function TaskMeta({
  project,
  branch,
  base,
  agent = null,
  parent = null,
  automatic,
  cost,
}: {
  project: string;
  branch: string;
  base: string;
  agent?: SavedAgentMark | null;
  parent?: ParentLink | null;
  automatic?: AutomaticRun;
  cost?: string;
}) {
  return (
    <>
      {agent && <AgentMeta agent={agent} />}
      <Name>{project}</Name>
      {branch && (
        <>
          <Separator>/</Separator>
          <GitBranch width={11} height={11} strokeWidth={2.25} className="shrink-0" />
          <Name>{branch}</Name>
          {base && <span className="shrink-0">← {base}</span>}
        </>
      )}
      {automatic && <AutomaticMeta automatic={automatic} />}
      <CostMeta cost={cost} noun="task" />
      {parent && <ParentMeta parent={parent} />}
    </>
  );
}

export function ChatMeta({
  workspace,
  project,
  agent,
  parent,
  automatic,
  cost,
}: {
  workspace: Workspace;
  project: string | null;
  agent: SavedAgentMark | null;
  parent: ParentLink | null;
  automatic?: AutomaticRun;
  cost?: string;
}) {
  return (
    <>
      {agent && <AgentMeta agent={agent} />}
      {project ? (
        <Name>{project}</Name>
      ) : (
        <>
          <WorkspaceBadge workspace={workspace} />
          <Name>{workspace.name}</Name>
        </>
      )}
      <Separator>·</Separator>
      <span className="shrink-0">Chat</span>
      {automatic && <AutomaticMeta automatic={automatic} />}
      <CostMeta cost={cost} noun="chat" />
      {parent && <ParentMeta parent={parent} />}
    </>
  );
}

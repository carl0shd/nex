import type { ReactNode } from "react";
import { Bot, GitBranch } from "lucide-react";
import type { Workspace } from "@native/db/types";
import { Monogram } from "@/components/atoms/entity-chip";
import { workspaceIcon } from "@/lib/workspace-icons";
import { workspaceImageUrl } from "@/lib/workspace-image";

export interface ParentLink {
  title: string;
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

export function AgentMark({ color }: { color: string }) {
  return (
    <span className="flex size-4 shrink-0 items-center justify-center rounded-[4px] bg-surface-raised shadow-[inset_0_0_0_1px_var(--line)]">
      <Bot
        width={10}
        height={10}
        strokeWidth={2}
        className="text-ink-2"
        style={color ? { color } : undefined}
      />
    </span>
  );
}

function WorkspaceBadge({ workspace }: { workspace: Workspace }) {
  return (
    <Monogram
      size="xs"
      color={workspace.color}
      image={workspaceImageUrl(workspace.customImage)}
      icon={workspaceIcon(workspace.icon)}
    >
      {workspace.name[0]}
    </Monogram>
  );
}

function ParentMeta({ parent }: { parent: ParentLink }) {
  return (
    <>
      <Separator>·</Separator>
      {parent.open ? (
        <button
          type="button"
          title={`Open ${parent.title}`}
          onClick={parent.open}
          className="interactive press min-w-0 cursor-pointer truncate rounded-chip select-none hover:text-ink-2"
        >
          from {parent.title}
        </button>
      ) : (
        <span title={parent.title} className="min-w-0 truncate">
          from {parent.title} · closed
        </span>
      )}
    </>
  );
}

export function TaskMeta({
  project,
  branch,
  base,
}: {
  project: string;
  branch: string;
  base: string;
}) {
  return (
    <>
      <Name>{project}</Name>
      {branch && (
        <>
          <Separator>/</Separator>
          <GitBranch width={11} height={11} strokeWidth={2.25} className="shrink-0" />
          <Name>{branch}</Name>
          {base && <span className="shrink-0">← {base}</span>}
        </>
      )}
    </>
  );
}

export function ChatMeta({
  workspace,
  project,
  agent,
  parent,
}: {
  workspace: Workspace;
  project: string | null;
  agent: { name: string; color: string } | null;
  parent: ParentLink | null;
}) {
  return (
    <>
      {agent && (
        <>
          <AgentMark color={agent.color} />
          <Name>{agent.name}</Name>
          <Separator>/</Separator>
        </>
      )}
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
      {parent && <ParentMeta parent={parent} />}
    </>
  );
}

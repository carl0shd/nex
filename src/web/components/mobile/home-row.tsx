import { ChevronDown, ChevronRight, Plus } from "lucide-react";
import { ClaudeTile } from "@/components/atoms/agent-tile";
import { StatusDot, type DotTone } from "@/components/atoms/status-dot";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import type { SavedAgentMark, SidebarTaskStatus } from "@/components/sidebar/types";
import type { RowMeta } from "@/lib/mobile-home";
import { cn } from "@/lib/utils";

const DOT: Record<SidebarTaskStatus, DotTone> = {
  waiting: "orange",
  running: "green",
  idle: "idle",
};

function MetaLine({ meta }: { meta: RowMeta }) {
  const text = meta.parts.join(" · ");
  return (
    <span className="flex min-w-0 items-center gap-1 text-sm text-ink-4">
      <span className="min-w-0 shrink truncate" title={text}>
        {text}
      </span>
      {meta.code && (
        <code title={meta.code} className="min-w-0 flex-1 truncate font-mono text-xs text-ink-3">
          {meta.code}
        </code>
      )}
    </span>
  );
}

export function HomeRow({
  title,
  status,
  meta,
  agent,
  onOpen,
}: {
  title: string;
  status: SidebarTaskStatus;
  meta: RowMeta;
  agent?: SavedAgentMark;
  onOpen: () => void;
}) {
  const waiting = status === "waiting";
  return (
    <button
      type="button"
      data-menu-row
      onClick={onOpen}
      className={cn(
        "interactive press-wide relative flex w-full cursor-pointer items-center gap-3 rounded-field px-3 text-left select-none",
        waiting ? "min-h-16 py-3" : "min-h-14 py-2.5",
      )}
    >
      <StatusDot tone={DOT[status]} size={8} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-md font-medium text-ink" title={title}>
          {title}
        </span>
        <MetaLine meta={meta} />
      </span>
      {agent ? (
        <SavedAgentTile icon={agent.icon} color={agent.color} size={22} />
      ) : status === "running" ? (
        <ClaudeTile size={22} />
      ) : null}
      {waiting && (
        <ChevronRight width={16} height={16} strokeWidth={2} className="shrink-0 text-ink-4" />
      )}
    </button>
  );
}

export function AgentHomeRow({
  agent,
  running,
  onOpen,
}: {
  agent: SavedAgentMark;
  running: boolean;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-menu-row
      onClick={onOpen}
      className="interactive press-wide relative flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-field px-3 py-2.5 text-left select-none"
    >
      <SavedAgentTile icon={agent.icon} color={agent.color} size={22} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-md font-medium text-ink" title={agent.name}>
          {agent.name}
        </span>
        {running && <span className="truncate text-sm text-ink-4">Working</span>}
      </span>
      {running ? (
        <StatusDot tone="green" size={8} />
      ) : (
        <Plus width={16} height={16} strokeWidth={2} className="shrink-0 text-ink-4" />
      )}
    </button>
  );
}

export function QuietRunsRow({
  count,
  open,
  onToggle,
}: {
  count: number;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      data-menu-row
      aria-expanded={open}
      onClick={onToggle}
      className="interactive press-wide relative flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-field pr-3 pl-[46px] text-left text-sm text-ink-4 select-none"
    >
      <span className="min-w-0 flex-1 truncate">
        {count} {count === 1 ? "check" : "checks"} · nothing new
      </span>
      <ChevronDown
        width={16}
        height={16}
        strokeWidth={2}
        className={cn("shrink-0 transition-transform duration-200 ease-out", open && "rotate-180")}
      />
    </button>
  );
}

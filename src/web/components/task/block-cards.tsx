import type { ReactNode } from "react";
import {
  Check,
  Clock4,
  ExternalLink,
  GitPullRequest,
  KeyRound,
  ListChecks,
  MapIcon,
  PenLine,
  TriangleAlert,
  WifiOff,
  X,
} from "lucide-react";
import { ClaudeTile } from "@/components/atoms/agent-tile";
import { HoverSwap } from "@/components/atoms/hover-swap";
import { Orbit } from "@/components/atoms/orbit";
import { Shimmer } from "@/components/atoms/shimmer";
import { Spinner } from "@/components/atoms/spinner";
import { DiffCount, type BlockIcon } from "@/components/task/blocks";
import { cn } from "@/lib/utils";

function CardShell({
  ring = "neutral",
  className,
  children,
}: {
  ring?: "neutral" | "waiting" | "plan";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col rounded-menu bg-surface-raised",
        ring === "neutral" && "shadow-[0_0_0_1px_var(--line-chip)]",
        ring === "waiting" && "shadow-[0_0_0_1px_var(--ring-waiting)]",
        ring === "plan" && "shadow-[0_0_0_1px_var(--ring-plan)]",
        className,
      )}
    >
      {children}
    </div>
  );
}

function CardHead({
  icon: Icon,
  tone = "muted",
  title,
  meta,
}: {
  icon: BlockIcon;
  tone?: "muted" | "orange" | "blue";
  title: string;
  meta?: string;
}) {
  return (
    <div className="flex items-center gap-[9px]">
      <span
        className={cn(
          "flex w-3.5 shrink-0 justify-center",
          tone === "muted" && "text-ink-3",
          tone === "orange" && "text-orange",
          tone === "blue" && "text-blue",
        )}
      >
        <Icon width={13} height={13} strokeWidth={2} />
      </span>
      <span className="text-sm font-medium text-ink">{title}</span>
      {meta && <span className="ml-auto text-2xs text-ink-4 tabular-nums">{meta}</span>}
    </div>
  );
}

export function CardButton({
  children,
  kind = "neutral",
  size = "md",
  disabled = false,
  title,
  className,
  onClick,
}: {
  children: ReactNode;
  kind?: "primary" | "neutral" | "quiet" | "danger";
  size?: "sm" | "md" | "touch";
  disabled?: boolean;
  title?: string;
  className?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={cn(
        "interactive press flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full font-medium whitespace-nowrap select-none",
        size === "md" && "h-7 px-3 text-xs",
        size === "sm" && "-my-1 h-6 px-2.5 text-2xs",
        size === "touch" && "h-11 min-w-0 justify-center px-4 text-md",
        kind === "primary" && "bg-accent text-on-accent hover:bg-accent-hover",
        kind === "neutral" &&
          "bg-elevated text-ink shadow-[0_0_0_1px_rgb(255_255_255/6%)] hover:bg-control-off",
        kind === "quiet" && "text-ink-3 hover:text-ink-2",
        kind === "danger" && "text-red hover:bg-red-tint",
        "disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
    >
      {children}
    </button>
  );
}

export type TodoState = "done" | "active" | "todo";

export function TodoPlan({ items }: { items: { label: string; state: TodoState }[] }) {
  const done = items.filter((item) => item.state === "done").length;
  return (
    <CardShell className="gap-2 px-3.5 py-3">
      <CardHead icon={ListChecks} title="Plan" meta={`${done} of ${items.length}`} />
      <div className="flex gap-[3px]">
        {items.map((item, i) => (
          <span
            key={i}
            className={cn(
              "h-[3px] flex-1 rounded-full",
              item.state === "done" && "bg-green",
              item.state === "active" && "bg-green/40",
              item.state === "todo" && "bg-hover-2",
            )}
          />
        ))}
      </div>
      <div>
        {items.map((item) => (
          <div key={item.label} className="flex h-[26px] items-center gap-2.5">
            {item.state === "done" && (
              <span className="flex size-3.5 items-center justify-center rounded-full bg-green-tint text-accent-ink">
                <Check width={9} height={9} strokeWidth={3} />
              </span>
            )}
            {item.state === "active" && (
              <span className="flex size-3.5 items-center justify-center">
                <Spinner accent />
              </span>
            )}
            {item.state === "todo" && (
              <span className="size-3.5 rounded-full shadow-[inset_0_0_0_1.5px_var(--ring-idle)]" />
            )}
            <span
              className={cn(
                "text-xs",
                item.state === "done" && "text-ink-4 line-through decoration-ink-6",
                item.state === "active" && "text-ink",
                item.state === "todo" && "text-ink-2",
              )}
            >
              {item.label}
            </span>
          </div>
        ))}
      </div>
    </CardShell>
  );
}

export function SubagentCard({
  name,
  task,
  meta,
  steps,
  onOpen,
  onStop,
}: {
  name: string;
  task: string;
  meta: string;
  steps: { icon: BlockIcon; verb: string; target: string; running?: boolean; prose?: boolean }[];
  onOpen?: () => void;
  onStop?: () => void;
}) {
  return (
    <CardShell className="gap-1 px-3 py-2.5">
      <div className="flex items-center gap-[9px]">
        <span className="flex size-3.5 shrink-0 items-center justify-center">
          <Orbit size="md" />
        </span>
        <CardTitle onOpen={onOpen}>{name}</CardTitle>
        <span className="truncate text-xs text-ink-3">{task}</span>
        <span className="ml-auto shrink-0 text-2xs text-ink-4 tabular-nums">{meta}</span>
        {onStop && (
          <CardButton kind="quiet" size="sm" onClick={onStop}>
            Stop
          </CardButton>
        )}
      </div>
      <div className="ml-[23px]">
        {steps.map(({ icon: Icon, verb, target, running, prose }, index) => (
          <div key={index} className="flex h-[22px] items-center gap-2 text-xs">
            <span className="flex w-3.5 shrink-0 justify-center text-ink-4">
              {running ? <Spinner /> : <Icon width={12} height={12} strokeWidth={2} />}
            </span>
            {running ? (
              <Shimmer className="font-medium">{verb}</Shimmer>
            ) : (
              <span className="font-medium text-ink-2">{verb}</span>
            )}
            <span className={cn("truncate text-ink-3", prose ? "text-xs" : "font-mono text-2xs")}>
              {target}
            </span>
          </div>
        ))}
      </div>
    </CardShell>
  );
}

function CardTitle({ onOpen, children }: { onOpen?: () => void; children: ReactNode }) {
  if (!onOpen) return <span className="shrink-0 text-sm font-medium text-ink">{children}</span>;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="interactive press shrink-0 cursor-pointer text-sm font-medium text-ink select-none hover:text-ink-2"
    >
      {children}
    </button>
  );
}

export type WorkflowAgentState = "queued" | "running" | "done" | "failed" | "skipped";

export interface WorkflowCardPhase {
  title: string;
  agents: { label: string; state: WorkflowAgentState; meta: string }[];
}

function AgentStateIcon({ state }: { state: WorkflowAgentState }) {
  if (state === "running") return <Spinner />;
  if (state === "done") {
    return (
      <span className="flex w-3 text-accent-ink">
        <Check width={11} height={11} strokeWidth={2.5} />
      </span>
    );
  }
  if (state === "failed") {
    return (
      <span className="flex w-3 text-red">
        <X width={11} height={11} strokeWidth={2.5} />
      </span>
    );
  }
  return (
    <span className="flex w-3 justify-center">
      <span className="size-1 rounded-full bg-ink-5" />
    </span>
  );
}

export function WorkflowCard({
  name,
  description,
  status,
  meta,
  phases,
  summary,
  onStop,
}: {
  name: string;
  description: string;
  status: "running" | "completed" | "failed" | "stopped";
  meta: string;
  phases: WorkflowCardPhase[];
  summary?: string;
  onStop?: () => void;
}) {
  return (
    <CardShell className="gap-1.5 px-3 py-2.5">
      <div className="flex items-center gap-[9px]">
        <span className="flex size-3.5 shrink-0 items-center justify-center">
          {status === "running" ? (
            <Orbit size="md" />
          ) : (
            <AgentStateIcon state={status === "completed" ? "done" : "failed"} />
          )}
        </span>
        <span className="shrink-0 text-sm font-medium text-ink">{name}</span>
        <span className="truncate text-xs text-ink-3">{description}</span>
        <span className="ml-auto shrink-0 text-2xs text-ink-4 tabular-nums">{meta}</span>
        {onStop && status === "running" && (
          <CardButton kind="quiet" size="sm" onClick={onStop}>
            Stop
          </CardButton>
        )}
      </div>
      {phases.length > 0 && (
        <div className="ml-[23px] flex flex-col gap-1">
          {phases.map((phase) => (
            <div key={phase.title} className="flex flex-col">
              {phases.length > 1 && (
                <span className="flex h-5 items-center text-2xs text-ink-4">{phase.title}</span>
              )}
              {phase.agents.map((agent, index) => (
                <div key={index} className="flex h-[22px] items-center gap-[9px] text-xs">
                  <AgentStateIcon state={agent.state} />
                  <span
                    className={cn(
                      "truncate font-medium",
                      agent.state === "queued" || agent.state === "skipped"
                        ? "text-ink-4"
                        : "text-ink-2",
                    )}
                  >
                    {agent.label}
                  </span>
                  <span className="ml-auto shrink-0 text-2xs text-ink-4 tabular-nums">
                    {agent.meta}
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}
      {summary && <p className="m-0 ml-[23px] text-xs text-ink-3">{summary}</p>}
    </CardShell>
  );
}

export function ParallelAgents({
  agents,
}: {
  agents: {
    name: string;
    task: string;
    meta: string;
    done: boolean;
    activity?: string;
    onOpen?: () => void;
    onStop?: () => void;
  }[];
}) {
  return (
    <div className="-mt-0.5 mb-1 ml-[23px]">
      {agents.map((agent, index) => (
        <div key={index} className="hover-swap-host flex h-[26px] items-center gap-[9px] text-xs">
          {agent.done ? (
            <span className="flex w-3 text-accent-ink">
              <Check width={11} height={11} strokeWidth={2.5} />
            </span>
          ) : (
            <Spinner />
          )}
          {agent.onOpen ? (
            <button
              type="button"
              onClick={agent.onOpen}
              className="interactive press shrink-0 cursor-pointer font-medium text-ink select-none hover:text-ink-2"
            >
              {agent.name}
            </button>
          ) : (
            <span className="shrink-0 font-medium text-ink">{agent.name}</span>
          )}
          {agent.activity ? (
            <Shimmer className="truncate">{agent.activity}</Shimmer>
          ) : (
            <span className="truncate text-ink-3">{agent.task}</span>
          )}
          {agent.onStop ? (
            <HoverSwap
              className="ml-auto"
              rest={<span className="text-2xs text-ink-4 tabular-nums">{agent.meta}</span>}
              hover={
                <CardButton kind="quiet" size="sm" onClick={agent.onStop}>
                  Stop
                </CardButton>
              }
            />
          ) : (
            <span className="ml-auto shrink-0 text-2xs text-ink-4 tabular-nums">{agent.meta}</span>
          )}
        </div>
      ))}
    </div>
  );
}

export function PlanApproval({
  title,
  steps,
  children,
  answering = false,
  onApprove,
  onKeepPlanning,
}: {
  title: string;
  steps?: string[];
  children?: ReactNode;
  answering?: boolean;
  onApprove?: () => void;
  onKeepPlanning?: () => void;
}) {
  return (
    <CardShell ring="plan" className="gap-2.5 px-3.5 py-3">
      <CardHead icon={MapIcon} tone="blue" title="Plan ready" meta="plan mode" />
      <div className="text-xs leading-[19px] text-ink-2">
        <span className="mb-1 block font-medium text-ink">{title}</span>
        {steps?.map((step, i) => (
          <span key={step} className="block">
            {i + 1}. {step}
          </span>
        ))}
        {children && (
          <div className="menu-scroll max-h-[280px] overflow-x-hidden overflow-y-auto select-text [&_h2]:text-base">
            {children}
          </div>
        )}
      </div>
      <div className="flex items-center gap-1.5">
        <CardButton kind="primary" disabled={answering} onClick={onApprove}>
          Approve plan
        </CardButton>
        <CardButton disabled={answering} onClick={onKeepPlanning}>
          Keep planning
        </CardButton>
        <span className="ml-auto text-2xs text-ink-4">or reply to change it</span>
      </div>
    </CardShell>
  );
}

export function PullRequestCard({
  title,
  number,
  branch,
  base = "main",
  files,
  diff,
  onOpen,
}: {
  title: string;
  number: number;
  branch: string;
  base?: string;
  files?: number;
  diff?: { added: number; removed: number };
  onOpen?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group/pr interactive press-large flex w-full cursor-pointer flex-col rounded-menu bg-surface-raised px-3 py-2.5 text-left shadow-[0_0_0_1px_var(--line-chip)] select-none hover:bg-elevated"
    >
      <div className="flex w-full items-center gap-2.5">
        <span className="flex size-7 shrink-0 items-center justify-center rounded-control bg-green-tint text-accent-ink">
          <GitPullRequest width={14} height={14} strokeWidth={2} />
        </span>
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="truncate text-sm font-medium text-ink">
            {title} <span className="font-normal text-ink-4">#{number}</span>
          </span>
          <span className="truncate text-2xs text-ink-4">
            <span>{branch}</span> → {base}
            {files !== undefined && ` · ${files} files `}
            {diff && <DiffCount {...diff} />}
          </span>
        </span>
        <span className="interactive ml-auto flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-elevated px-3 text-xs font-medium whitespace-nowrap text-ink shadow-[0_0_0_1px_rgb(255_255_255/6%)] group-hover/pr:bg-control-off">
          <ExternalLink width={11} height={11} strokeWidth={2} />
          Open
        </span>
      </div>
    </button>
  );
}

export function UsageLimitCard({
  resets,
  body,
  account,
  onContinue,
  onNotify,
}: {
  resets?: string;
  body: string;
  account?: string;
  onContinue?: () => void;
  onNotify?: () => void;
}) {
  return (
    <CardShell ring="waiting" className="gap-2.5 px-3.5 py-3">
      <CardHead
        icon={Clock4}
        tone="orange"
        title="Session limit reached"
        meta={resets ? `resets ${resets}` : undefined}
      />
      <span className="text-xs text-ink-3">{body}</span>
      {(account || onNotify) && (
        <div className="flex gap-1.5">
          {account && (
            <CardButton onClick={onContinue}>
              <ClaudeTile size={16} />
              Continue on {account}
            </CardButton>
          )}
          {onNotify && (
            <CardButton kind="quiet" onClick={onNotify}>
              Notify me at reset
            </CardButton>
          )}
        </div>
      )}
    </CardShell>
  );
}

export function TurnSummary({
  files,
  diff,
  onView,
}: {
  files: number;
  diff: { added: number; removed: number };
  onView?: () => void;
}) {
  return (
    <div className="flex h-[34px] items-center gap-2.5 rounded-field px-2.5 shadow-[inset_0_0_0_1px_var(--line)]">
      <span className="flex w-3.5 shrink-0 justify-center text-ink-3">
        <PenLine width={13} height={13} strokeWidth={2} />
      </span>
      <span className="text-xs text-ink-2">
        Changed {files} {files === 1 ? "file" : "files"}
      </span>
      <DiffCount {...diff} />
      <button
        type="button"
        onClick={onView}
        className="interactive press ml-auto cursor-pointer text-xs text-accent-ink select-none hover:underline"
      >
        View changes →
      </button>
    </div>
  );
}

export function SystemDivider({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-[30px] items-center gap-2.5 text-2xs text-ink-4">
      <span className="h-px flex-1 bg-line-chip" />
      {children}
      <span className="h-px flex-1 bg-line-chip" />
    </div>
  );
}

type SystemKind = "offline" | "crashed" | "ended" | "signedOut";

const SYSTEM: Record<SystemKind, { icon: BlockIcon; tone: string }> = {
  offline: { icon: WifiOff, tone: "text-orange" },
  crashed: { icon: TriangleAlert, tone: "text-red" },
  ended: { icon: Clock4, tone: "text-ink-3" },
  signedOut: { icon: KeyRound, tone: "text-orange" },
};

export function SystemRow({
  kind,
  title,
  description,
  actions,
}: {
  kind: SystemKind;
  title: string;
  description: string;
  actions: { label: string; primary?: boolean; onClick?: () => void }[];
}) {
  const { icon: Icon, tone } = SYSTEM[kind];
  return (
    <div className="flex items-start gap-2.5 px-0.5 py-1">
      <span className={cn("flex pt-0.5", tone)}>
        <Icon width={15} height={15} strokeWidth={2} />
      </span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-medium text-ink">{title}</span>
        <span className="text-xs text-ink-3">{description}</span>
      </span>
      <span className="ml-auto flex shrink-0 gap-3.5 self-center">
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            onClick={action.onClick}
            className={cn(
              "interactive press h-[22px] cursor-pointer text-xs font-medium whitespace-nowrap select-none",
              action.primary
                ? "text-accent-ink hover:text-accent-hover"
                : "text-ink-3 hover:text-ink-2",
            )}
          >
            {action.label}
          </button>
        ))}
      </span>
    </div>
  );
}

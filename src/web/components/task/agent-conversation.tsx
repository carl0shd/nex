import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import {
  Ban,
  Brain,
  CircleHelp,
  Cpu,
  Eye,
  File as FileIcon,
  Folder,
  GitCommitHorizontal,
  Globe,
  ImageIcon,
  MapIcon,
  PenLine,
  Plug,
  RefreshCw,
  Search,
  SquareSlash,
  Sparkles,
  SquarePlay,
  TriangleAlert,
  Workflow,
  Wrench,
} from "lucide-react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Expand } from "@/components/atoms/expand";
import { LogoTile } from "@/components/atoms/logo-tile";
import {
  ParallelAgents,
  PullRequestCard,
  SubagentCard,
  SystemDivider,
  WorkflowCard,
  SystemRow,
  TodoPlan,
  TurnSummary,
  UsageLimitCard,
  type TodoState,
} from "@/components/task/block-cards";
import {
  BlockNote,
  BlockRow,
  BlockTag,
  ConnectorList,
  DiffLines,
  FileList,
  GrepMatches,
  ImagePreview,
  NexBlockIcon,
  OutputLines,
  WebResults,
  WorkSummaryRow,
  type BlockIcon,
} from "@/components/task/blocks";
import {
  ContextMeter,
  QueuedMessage,
  ResponseActions,
  ThinkingLine,
  ThoughtToggle,
} from "@/components/task/agent-flow";
import { WorkingLine } from "@/components/task/conversation";
import { ConversationFrozen, useConversationClock } from "@/components/task/conversation-frozen";
import {
  HoveredResponse,
  RowId,
  RowMemory,
  createHoverStore,
  rememberRowState,
  responseKeyAt,
  useResponseHovered,
  useRowState,
} from "@/components/task/conversation-rows";
import { ConversationSearch } from "@/components/task/conversation-search";
import { JumpToLatest } from "@/components/task/jump-to-latest";
import { MarkdownText } from "@/components/task/markdown-text";
import { QueuedText, UserMessage, type ImageNames } from "@/components/task/user-message";
import { useAgentLiveSelect } from "@/hooks/use-agent-live";
import { useRevealedLength } from "@/hooks/use-revealed-length";
import { useClock } from "@/hooks/use-clock";
import { useSettled } from "@/hooks/use-settled";
import { useTextSearch } from "@/hooks/use-text-search";
import { useSelectedRows } from "@/hooks/use-selected-rows";
import {
  turnTokens,
  type AgentExit,
  type ApiRetry,
  type LiveBlock,
  type LiveState,
  type SubagentStep,
} from "@/lib/agent-live";
import type { AgentTask } from "@native/agents/agent-tasks";
import type { McpServer } from "@native/agents/mcp-servers";
import { connectorGroups, isMcpListCommand } from "@/lib/connectors";
import { agentTaskMeta, workflowMeta, workflowPhases } from "@/lib/agent-task-display";
import { describeTool, formatDuration, relativePath, type ToolIcon } from "@/lib/tool-display";
import type { ConversationItem, ToolCall, TodoStatus } from "@/lib/transcript";
import { exactTime, relativeTimeLong } from "@/lib/relative-time";
import { compactTokens } from "@/lib/usage";
import { limitResetAt, limitResetLabel } from "@/lib/usage-limit";
import { cn } from "@/lib/utils";
import {
  insertsAfterItems,
  type BranchMove,
  type ConversationInsert,
} from "@/lib/conversation-inserts";
import { reuseItems } from "@/lib/conversation-reuse";
import {
  WINDOW_AFTER_ITEMS,
  alwaysShownFrom,
  estimateRowHeight,
  shownIndexes,
  windowSlots,
  type WindowSlot,
} from "@/lib/conversation-window";
import {
  foldLabel,
  foldMatches,
  historyRows,
  lastFoldKey,
  opensTurn,
  responses,
  rowInserts,
  type HistoryRow,
} from "@/lib/turn-fold";

const elapsedLabel = (seconds: number) =>
  seconds < 10 ? `${seconds}s` : formatDuration(seconds * 1000);

const ICONS: Record<ToolIcon, BlockIcon> = {
  read: Eye,
  write: FileIcon,
  edit: PenLine,
  bash: SquarePlay,
  search: Search,
  find: Folder,
  web: Globe,
  agent: Cpu,
  workflow: Workflow,
  skill: Sparkles,
  question: CircleHelp,
  plug: Plug,
  tool: Wrench,
  error: TriangleAlert,
  denied: Ban,
  commit: GitCommitHorizontal,
  plan: MapIcon,
  image: ImageIcon,
  nex: NexBlockIcon,
  memory: Brain,
};

const TODO_STATE: Record<TodoStatus, TodoState> = {
  completed: "done",
  in_progress: "active",
  pending: "todo",
};

const STICK_THRESHOLD_PX = 48;
const EXPAND_MS = 260;
const THINKING_DELAY_MS = 400;
const VISIBLE_OUTPUT_LINES = 8;
const SUBAGENT_STEPS = 3;
const CONTEXT_WARNING = 80;
const ANSWERED_IN_CARD = new Set(["AskUserQuestion", "ExitPlanMode"]);
const EDIT_TOOLS = new Set(["Edit", "MultiEdit", "Write", "NotebookEdit"]);

export interface ConversationActions {
  onCloseTask?: () => void;
  onOpenImages?: (images: readonly string[], index: number, names: ImageNames) => void;
  onRetryOnline?: () => void;
  onResume?: () => void;
  onStartFresh?: () => void;
  onOpenInTerminal?: (command: string) => void;
  onOpenUrl?: (url: string) => void;
  onViewChanges?: () => void;
  onCompact?: () => void;
  onRestart?: () => void;
  continueOn?: { account: string; run: () => void };
  signIn?: { account: string; run: () => void };
  onNotifyAtReset?: (at: Date) => void;
  onStopTask?: (taskId: string) => void;
  onOpenSubagent?: (toolUseId: string, title: string) => void;
  onLoadMcpServers?: () => Promise<McpServer[]>;
  mcp?: McpControls;
}

export interface McpControls {
  servers: readonly McpServer[];
  busy: ReadonlySet<string>;
  onToggle: (name: string, enabled: boolean) => void;
  onRetry: (name: string) => void;
}

const AGENT_TOOLS = new Set(["Agent", "Task"]);
const NO_TASKS: Record<string, AgentTask> = {};
const NO_INSERTS: readonly ConversationInsert[] = [];
type TasksByCall = Record<string, AgentTask>;

function stepRows(steps: readonly SubagentStep[], cwd: string) {
  return steps.slice(-SUBAGENT_STEPS).map((step) => {
    const display = describeTool({ id: step.id, name: step.name, input: step.input }, cwd);
    return {
      icon: ICONS[display.icon],
      verb: step.done ? display.verb : display.runningVerb,
      target: display.target || step.name,
      running: !step.done,
      prose: display.prose,
    };
  });
}

const MIN_SHOWN_SECONDS = 2;

function activityRows(task: AgentTask) {
  return [
    {
      icon: ICONS.agent,
      verb: task.activity || "Starting",
      target: task.lastTool,
      running: true,
      prose: true,
    },
  ];
}

const ToolBlock = memo(function ToolBlock({
  call,
  cwd,
  live,
  steps,
  task,
  branch,
  base,
  actions,
}: {
  call: ToolCall;
  cwd: string;
  live: boolean;
  steps?: readonly SubagentStep[];
  task?: AgentTask;
  branch: string;
  base: string;
  actions: ConversationActions;
}) {
  const display = describeTool(call, cwd);
  const [open, setOpen] = useRowState<boolean | null>("open", null);
  const running = live && !call.result;
  const taskRunning = task?.status === "running";
  const now = useConversationClock(running || taskRunning ? 1000 : task ? 60_000 : null);
  const elapsed = call.startedAt ? Math.round((now - Date.parse(call.startedAt)) / 1000) : 0;
  const isAgent = AGENT_TOOLS.has(call.name);
  const openSubagent =
    isAgent && actions.onOpenSubagent
      ? () => actions.onOpenSubagent?.(call.id, display.target || display.verb)
      : undefined;
  const stopTask = task && taskRunning && actions.onStopTask;

  if (!call.result && ANSWERED_IN_CARD.has(call.name)) return null;
  if (call.name === "Workflow" && task) {
    return (
      <WorkflowCard
        name={task.name || display.verb}
        description={task.description || display.target}
        status={task.status}
        meta={workflowMeta(task, now)}
        phases={workflowPhases(task)}
        onStop={stopTask ? () => stopTask(task.id) : undefined}
      />
    );
  }
  if (isAgent && task && taskRunning) {
    return (
      <SubagentCard
        name={display.verb}
        task={display.target}
        meta={agentTaskMeta(task, now)}
        steps={steps?.length ? stepRows(steps, cwd) : activityRows(task)}
        onOpen={openSubagent}
        onStop={stopTask ? () => stopTask(task.id) : undefined}
      />
    );
  }
  if (running && steps?.length) {
    const seconds = elapsed;
    return (
      <SubagentCard
        name={display.verb}
        task={display.target}
        meta={[
          `${steps.length} ${steps.length === 1 ? "tool" : "tools"}`,
          seconds > 0 && elapsedLabel(seconds),
        ]
          .filter(Boolean)
          .join(" · ")}
        steps={stepRows(steps, cwd)}
        onOpen={openSubagent}
      />
    );
  }
  if (running)
    return (
      <BlockRow
        running
        verb={display.runningVerb}
        target={display.target}
        prose={display.prose}
        code={Boolean(display.command)}
        meta={elapsed >= MIN_SHOWN_SECONDS ? elapsedLabel(elapsed) : undefined}
      />
    );
  if (display.pullRequest) {
    const pr = display.pullRequest;
    return (
      <PullRequestCard
        title={pr.title}
        number={pr.number}
        branch={pr.branch ?? branch}
        base={pr.base ?? base}
        onOpen={() => actions.onOpenUrl?.(pr.url)}
      />
    );
  }

  const detail = display.detail;
  const commandNote = display.note?.mono ? display.note : undefined;
  const plainNote = display.note && !display.note.mono ? display.note : undefined;
  const expandable = Boolean((detail && detail.kind !== "note") || commandNote);
  const shown = open ?? display.openByDefault;
  const opensSheet = !expandable && Boolean(call.result) && openSubagent;
  const endedEarly = task && (task.status === "stopped" || task.status === "failed");
  const command = display.command;
  return (
    <div className="flex flex-col">
      <BlockRow
        icon={ICONS[display.icon]}
        lead={display.lead ? <LogoTile size="xs">{display.lead}</LogoTile> : undefined}
        tone={display.tone}
        verb={display.verb}
        target={display.target}
        prose={display.prose}
        code={Boolean(display.command)}
        aside={display.aside}
        tags={
          display.newFile ? (
            <BlockTag tone="new">new</BlockTag>
          ) : display.tag ? (
            <BlockTag mono>{display.tag}</BlockTag>
          ) : undefined
        }
        diff={display.diff}
        meta={endedEarly ? task.status : display.meta}
        metaTone={endedEarly ? "red" : display.metaTone}
        chevron={expandable ? (shown ? "down" : "right") : opensSheet ? "right" : undefined}
        onToggle={expandable ? () => setOpen(!shown) : opensSheet || undefined}
      />
      {plainNote && <BlockNote>{plainNote.text}</BlockNote>}
      {detail?.kind === "note" && <BlockNote>{detail.text}</BlockNote>}
      {expandable && (
        <Expand open={shown}>
          <div className="flex flex-col gap-1.5">
            {commandNote && (
              <BlockNote mono wrap>
                {commandNote.text}
              </BlockNote>
            )}
            {detail?.kind === "diff" && <DiffLines lines={detail.lines} />}
            {detail?.kind === "output" && (
              <OutputLines
                lines={detail.lines}
                visible={VISIBLE_OUTPUT_LINES}
                onOpenInTerminal={
                  command && actions.onOpenInTerminal
                    ? () => actions.onOpenInTerminal?.(command)
                    : undefined
                }
              />
            )}
            {detail?.kind === "matches" && (
              <GrepMatches term={detail.term} matches={detail.matches} />
            )}
            {detail?.kind === "files" && <FileList files={detail.files} />}
            {detail?.kind === "web" && (
              <WebResults results={detail.results} onOpen={actions.onOpenUrl} />
            )}
            {detail?.kind === "image" && (
              <ImagePreview
                src={detail.src}
                alt={display.target}
                onOpen={
                  actions.onOpenImages &&
                  (() => actions.onOpenImages?.([detail.src], 0, [display.target || undefined]))
                }
              />
            )}
          </div>
        </Expand>
      )}
    </div>
  );
});

const isFinished = (call: ToolCall) =>
  Boolean(call.result) &&
  (call.result?.data?.status !== "async_launched" || Boolean(call.backgroundStatus));

function lastStepText(steps: readonly SubagentStep[] | undefined, cwd: string): string {
  const step = steps?.at(-1);
  if (!step || step.done) return "";
  const display = describeTool({ id: step.id, name: step.name, input: step.input }, cwd);
  return [display.runningVerb, display.target].filter(Boolean).join(" ");
}

function AgentsBlock({
  calls,
  cwd,
  subagents,
  tasks,
  actions,
}: {
  calls: ToolCall[];
  cwd: string;
  subagents: Record<string, SubagentStep[]>;
  tasks: TasksByCall;
  actions: ConversationActions;
}) {
  const done = calls.filter(isFinished).length;
  const [open, setOpen] = useRowState<boolean | null>("open", null);
  const now = useConversationClock(
    calls.some((call) => tasks[call.id]?.status === "running") ? 1000 : null,
  );
  const shown = open ?? done < calls.length;
  return (
    <div className="flex flex-col">
      <BlockRow
        icon={Cpu}
        verb={`${calls.length} agents`}
        target={<span className="text-ink-4">in parallel</span>}
        prose
        meta={`${done} of ${calls.length} done`}
        chevron={shown ? "down" : "right"}
        onToggle={() => setOpen(!shown)}
      />
      <Expand open={shown}>
        <ParallelAgents
          agents={calls.map((call) => {
            const display = describeTool(call, cwd);
            const task = tasks[call.id];
            const running = task?.status === "running";
            const stop = running && actions.onStopTask;
            return {
              name: display.verb,
              task: display.target,
              meta: (running ? agentTaskMeta(task, now) : display.meta) ?? "",
              done: task ? !running : isFinished(call),
              activity: running ? lastStepText(subagents[call.id], cwd) || task.activity : "",
              onOpen: actions.onOpenSubagent
                ? () => actions.onOpenSubagent?.(call.id, display.target || display.verb)
                : undefined,
              onStop: stop ? () => stop(task.id) : undefined,
            };
          })}
        />
      </Expand>
    </div>
  );
}

const SHORT_OUTPUT_CHARS = 90;

function CommandBlock({ name, output }: { name: string; output?: string }) {
  const [open, setOpen] = useRowState("open", true);
  const short = output && !output.includes("\n") && output.length <= SHORT_OUTPUT_CHARS;
  if (!output || short) {
    return (
      <div className="flex flex-col">
        <BlockRow icon={SquareSlash} verb="Ran" target={name} />
        {short && <BlockNote>{output}</BlockNote>}
      </div>
    );
  }
  const lines = output.split("\n");
  return (
    <div className="flex flex-col">
      <BlockRow
        icon={SquareSlash}
        verb="Ran"
        target={name}
        chevron={open ? "down" : "right"}
        onToggle={() => setOpen(!open)}
      />
      <Expand open={open}>
        <OutputLines
          lines={lines.map((text) => ({ text, tone: "ink" as const }))}
          visible={VISIBLE_OUTPUT_LINES * 2}
        />
      </Expand>
    </div>
  );
}

function McpCommandBlock({
  name,
  output,
  onLoad,
  controls,
}: {
  name: string;
  output?: string;
  onLoad?: () => Promise<McpServer[]>;
  controls?: McpControls;
}) {
  const [loaded, setServers] = useRowState<readonly McpServer[] | null>("servers", null);
  const servers = loaded && controls?.servers.length ? controls.servers : loaded;
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useRowState("open", true);
  const canLoad = Boolean(onLoad);
  const load = useEffectEvent(() => onLoad?.());
  useEffect(() => {
    if (!canLoad) return;
    let cancelled = false;
    load()
      ?.then((next) => {
        if (cancelled) return;
        setServers(next.length ? next : null);
        setFailed(!next.length);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [canLoad, setServers]);
  if (!servers && (!canLoad || failed)) return <CommandBlock name={name} output={output} />;
  const connected = servers?.filter((server) => server.status === "connected").length ?? 0;
  return (
    <div className="flex flex-col">
      <BlockRow
        icon={SquareSlash}
        verb="Ran"
        target={name}
        meta={servers ? `${connected} of ${servers.length} connected` : undefined}
        chevron={servers ? (open ? "down" : "right") : undefined}
        onToggle={servers ? () => setOpen(!open) : undefined}
      />
      <Expand open={open && Boolean(servers)}>
        {servers && (
          <ConnectorList
            groups={connectorGroups(servers, controls?.busy)}
            onToggle={controls?.onToggle}
            onRetry={controls?.onRetry}
          />
        )}
      </Expand>
    </div>
  );
}

function ReadsBlock({ calls, cwd }: { calls: ToolCall[]; cwd: string }) {
  const [open, setOpen] = useRowState("open", false);
  const lineCount = (call: ToolCall) =>
    Number((call.result?.data?.file as { numLines?: number } | undefined)?.numLines ?? 0);
  const total = calls.reduce((sum, call) => sum + lineCount(call), 0);
  return (
    <div className="flex flex-col">
      <BlockRow
        icon={Eye}
        verb="Read"
        target={`${calls.length} files`}
        meta={total ? `${total} lines` : undefined}
        chevron={open ? "down" : "right"}
        onToggle={() => setOpen(!open)}
      />
      <Expand open={open}>
        <FileList
          files={calls.map((call) => ({
            path: relativePath(String(call.input.file_path ?? ""), cwd),
            meta: lineCount(call) ? String(lineCount(call)) : "",
          }))}
        />
      </Expand>
    </div>
  );
}

function ThoughtBlock({ text, seconds }: { text: string; seconds: number }) {
  const [open, setOpen] = useRowState("open", false);
  if (!text) return <ThoughtToggle seconds={seconds} />;
  return (
    <div className="flex flex-col">
      <ThoughtToggle seconds={seconds} open={open} onToggle={() => setOpen(!open)} />
      <Expand open={open}>
        <div className="mt-1 border-l-2 border-line-chip pl-3 text-xs leading-[18px] whitespace-pre-wrap text-ink-4 select-text">
          {text}
        </div>
      </Expand>
    </div>
  );
}

function MovedDivider({ branch, base }: BranchMove) {
  return (
    <SystemDivider>
      Moved to <span className="text-ink-3">{branch}</span> from{" "}
      <span className="text-ink-3">{base}</span>
    </SystemDivider>
  );
}

function CompactedBlock({
  before,
  after,
  summary,
}: {
  before?: number;
  after?: number;
  summary?: string;
}) {
  const [open, setOpen] = useRowState("open", false);
  const tokens =
    before !== undefined && after !== undefined
      ? ` · ${compactTokens(before)} → ${compactTokens(after)} tokens`
      : "";
  return (
    <div className="flex flex-col">
      <SystemDivider>
        Context compacted{tokens}
        {summary && (
          <button
            type="button"
            onClick={() => setOpen(!open)}
            className="interactive press cursor-pointer text-ink-3 select-none hover:text-ink-2"
          >
            · {open ? "Hide summary" : "View summary"}
          </button>
        )}
      </SystemDivider>
      {summary && (
        <Expand open={open}>
          <div className="mt-1 rounded-control bg-inset px-3.5 py-3 text-xs shadow-[inset_0_0_0_1px_var(--line-soft)] select-text">
            <MarkdownText text={summary} />
          </div>
        </Expand>
      )}
    </div>
  );
}

const NOW_TICK_MS = 60_000;

function LimitCard({ text, actions }: { text: string; actions: ConversationActions }) {
  const now = new Date(useConversationClock(NOW_TICK_MS));
  const resetAt = limitResetAt(text, now);
  const notify = actions.onNotifyAtReset;
  return (
    <UsageLimitCard
      resets={limitResetLabel(text, now)}
      body="Claude stopped here. Send a message once the limit resets to pick it up again."
      account={actions.continueOn?.account}
      onContinue={actions.continueOn?.run}
      onNotify={resetAt && resetAt > now && notify ? () => notify(resetAt) : undefined}
    />
  );
}

interface ItemProps {
  item: ConversationItem;
  cwd: string;
  live: boolean;
  subagents: Record<string, SubagentStep[]>;
  tasks: TasksByCall;
  branch: string;
  base: string;
  actions: ConversationActions;
}

function callIds(item: ConversationItem): string[] {
  if (item.kind === "tool") return [item.call.id];
  if (item.kind === "agents") return item.calls.map((call) => call.id);
  return [];
}

function sameItemProps(previous: ItemProps, next: ItemProps): boolean {
  return (
    previous.item === next.item &&
    previous.cwd === next.cwd &&
    previous.branch === next.branch &&
    previous.base === next.base &&
    previous.actions === next.actions &&
    (next.item.kind !== "tool" || previous.live === next.live) &&
    callIds(next.item).every(
      (id) =>
        previous.subagents[id] === next.subagents[id] && previous.tasks[id] === next.tasks[id],
    )
  );
}

const Item = memo(function Item({
  item,
  cwd,
  live,
  subagents,
  tasks,
  branch,
  base,
  actions,
}: ItemProps) {
  switch (item.kind) {
    case "user":
      return (
        <UserMessage
          text={item.text}
          images={item.images}
          cwd={cwd}
          onOpenImages={actions.onOpenImages}
          onOpenUrl={actions.onOpenUrl}
        />
      );
    case "text":
      return (
        <div className="select-text">
          <MarkdownText text={item.text} />
        </div>
      );
    case "tool":
      return (
        <ToolBlock
          call={item.call}
          cwd={cwd}
          live={live}
          steps={subagents[item.call.id]}
          task={tasks[item.call.id]}
          branch={branch}
          base={base}
          actions={actions}
        />
      );
    case "reads":
      return <ReadsBlock calls={item.calls} cwd={cwd} />;
    case "agents":
      return (
        <AgentsBlock
          calls={item.calls}
          cwd={cwd}
          subagents={subagents}
          tasks={tasks}
          actions={actions}
        />
      );
    case "todos":
      return (
        <TodoPlan
          items={item.todos.map((todo) => ({
            label: todo.label,
            state: TODO_STATE[todo.status],
          }))}
        />
      );
    case "command":
      return isMcpListCommand(item.name) ? (
        <McpCommandBlock
          name={item.name}
          output={item.output}
          onLoad={actions.onLoadMcpServers}
          controls={actions.mcp}
        />
      ) : (
        <CommandBlock name={item.name} output={item.output} />
      );
    case "divider":
      return <SystemDivider>{item.label}</SystemDivider>;
    case "moved":
      return <MovedDivider branch={item.branch} base={item.base} />;
    case "compacted":
      return <CompactedBlock before={item.before} after={item.after} summary={item.summary} />;
    case "thought":
      return <ThoughtBlock text={item.text} seconds={item.seconds} />;
    case "limit":
      return <LimitCard text={item.text} actions={actions} />;
    case "signedOut":
      return (
        <SystemRow
          kind="signedOut"
          title="Signed out of Claude"
          description={
            actions.signIn
              ? `Sign in to ${actions.signIn.account} again and Claude picks up where it stopped.`
              : "This message didn't reach Claude."
          }
          actions={
            actions.signIn ? [{ label: "Sign in", primary: true, onClick: actions.signIn.run }] : []
          }
        />
      );
  }
}, sameItemProps);

type FoldRow = Extract<HistoryRow, { kind: "fold" }>;

interface FoldProps extends Omit<ItemProps, "item"> {
  fold: FoldRow;
  items: readonly ConversationItem[];
  searchHit: boolean;
  onExpand: () => void;
}

function sameFoldProps(previous: FoldProps, next: FoldProps): boolean {
  const a = previous.fold;
  const b = next.fold;
  return (
    a.key === b.key &&
    a.summary.steps === b.summary.steps &&
    a.summary.failed === b.summary.failed &&
    a.summary.durationMs === b.summary.durationMs &&
    a.indices.length === b.indices.length &&
    previous.searchHit === next.searchHit &&
    previous.onExpand === next.onExpand &&
    b.indices.every(
      (index, at) =>
        a.indices[at] === index &&
        sameItemProps(
          { ...previous, item: previous.items[index] },
          { ...next, item: next.items[index] },
        ),
    )
  );
}

const FoldBlock = memo(function FoldBlock({
  fold,
  items,
  searchHit,
  onExpand,
  ...itemProps
}: FoldProps) {
  const [open, setOpen] = useRowState("open", false);
  const shown = open || searchHit;
  const label = foldLabel(fold.summary);
  return (
    <div className="flex flex-col">
      <WorkSummaryRow
        verb={label.verb}
        steps={label.steps}
        failed={label.failed}
        open={shown}
        onToggle={() => {
          if (!shown) onExpand();
          setOpen(!shown);
        }}
      />
      <Expand open={shown}>
        <div className="mt-0.5 ml-1.5 flex flex-col border-l border-line-chip pl-4">
          {fold.indices.map((index, at) => {
            const item = items[index];
            const previous = items[fold.indices[at - 1]];
            return (
              <div
                key={item.id}
                className={cn(
                  "flex flex-col",
                  at > 0 && stepGap(isToolRow(item) && isToolRow(previous)),
                )}
              >
                <RowId value={item.id}>
                  <Item item={item} {...itemProps} />
                </RowId>
              </div>
            );
          })}
        </div>
      </Expand>
    </div>
  );
}, sameFoldProps);

function turnChanges(items: readonly ConversationItem[], cwd: string) {
  const files = new Set<string>();
  let added = 0;
  let removed = 0;
  for (const item of items) {
    if (item.kind !== "tool" || !EDIT_TOOLS.has(item.call.name) || item.call.result?.isError)
      continue;
    const path = String(item.call.input.file_path ?? item.call.input.notebook_path ?? "");
    if (!path.startsWith(`${cwd}/`)) continue;
    const display = describeTool(item.call, "");
    if (!display.diff) continue;
    files.add(display.target);
    added += display.diff.added ?? 0;
    removed += display.diff.removed ?? 0;
  }
  return files.size ? { files: files.size, diff: { added, removed } } : null;
}

function RetryRow({ retry }: { retry: ApiRetry }) {
  const now = useConversationClock(1000);
  const wait = Math.max(0, retry.retryAt - now);
  return (
    <BlockRow
      lead={<RefreshCw width={12} height={12} strokeWidth={2} className="animate-spin" />}
      tone="orange"
      verb="Retrying"
      target={retry.error.replace(/_/g, " ")}
      prose
      meta={[
        wait > 0 && `in ${formatDuration(wait)}`,
        retry.maxRetries > 0 && `attempt ${retry.attempt} of ${retry.maxRetries}`,
      ]
        .filter(Boolean)
        .join(" · ")}
      metaTone="orange"
    />
  );
}

function ExitRow({
  exit,
  onRestart,
  onCloseTask,
}: {
  exit: AgentExit;
  onRestart?: () => void;
  onCloseTask?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const now = useConversationClock(60_000);
  const log = exit.log.split("\n").filter(Boolean);
  if (exit.missingWorktree) {
    return (
      <SystemRow
        kind="crashed"
        title="This task's worktree is gone"
        description="Its folder was deleted. Close it and start a new task."
        actions={[{ label: "Close task", primary: true, onClick: onCloseTask }]}
      />
    );
  }
  const logToggle = log.length
    ? [{ label: open ? "Hide log" : "View log", onClick: () => setOpen(!open) }]
    : [];
  return (
    <div className="flex flex-col">
      {exit.moveFailed ? (
        <SystemRow
          kind="crashed"
          title="Couldn’t move to the branch"
          description="This conversation stays where it was. Start a branch to try again."
          actions={logToggle}
        />
      ) : (
        <SystemRow
          kind="crashed"
          title="Claude Code exited unexpectedly"
          description={`${exit.code === null ? "It stopped" : `Exit code ${exit.code}`} · ${relativeTimeLong(exit.at, now)}. Your changes are safe in the worktree.`}
          actions={[...logToggle, { label: "Restart", primary: true, onClick: onRestart }]}
        />
      )}
      {log.length > 0 && (
        <Expand open={open}>
          <OutputLines
            lines={log.map((text) => ({ text, tone: "red" as const }))}
            visible={VISIBLE_OUTPUT_LINES * 2}
          />
        </Expand>
      )}
    </div>
  );
}

const BLURRED_TAIL = 6;

function LiveText({ text, live }: { text: string; live: boolean }) {
  const shown = text.slice(0, useRevealedLength(text, live));
  const split = Math.max(0, shown.length - BLURRED_TAIL);
  return (
    <div className="select-text">
      <MarkdownText text={shown.slice(0, split)} streamTail={shown.slice(split)} />
    </div>
  );
}

function LiveBlockView({ block, cwd, live }: { block: LiveBlock; cwd: string; live: boolean }) {
  if (block.kind === "text") return <LiveText text={block.text} live={live} />;
  if (block.kind === "tool") {
    const display = describeTool({ id: "live", name: block.name, input: block.input }, cwd);
    return (
      <BlockRow
        running
        verb={display.runningVerb}
        target={display.target}
        prose={display.prose}
        code={Boolean(display.command)}
      />
    );
  }
  return null;
}

function edgeMask(above: boolean, below: boolean): string | undefined {
  if (!above && !below) return undefined;
  const top = above ? "transparent 0, black 48px" : "black 0";
  const bottom = below ? "black calc(100% - 72px), transparent 100%" : "black 100%";
  return `linear-gradient(to bottom, ${top}, ${bottom})`;
}

interface ResponseGroup {
  key: string;
  indices: number[];
  interrupted: boolean;
  summary: {
    text: string;
    at: number | null;
    changes: ReturnType<typeof turnChanges>;
  } | null;
}

function responseGroups(items: readonly ConversationItem[], cwd: string): ResponseGroup[] {
  return responses(items).map((indices) => {
    const group = indices.map((index) => items[index]);
    const texts = group.flatMap((item) => (item.kind === "text" ? [item] : []));
    const lastText = texts.at(-1);
    const lastInGroup = group[group.length - 1];
    return {
      key: group[0].id,
      indices,
      interrupted: lastInGroup.kind === "divider" && lastInGroup.label === "Interrupted by you",
      summary:
        opensTurn(group[0]) || !lastText
          ? null
          : {
              text: texts.map((item) => item.text).join("\n\n"),
              at: lastText.at ? Date.parse(lastText.at) : null,
              changes: turnChanges(group, cwd),
            },
    };
  });
}

function rowFooter(
  groups: readonly ResponseGroup[],
  rows: readonly HistoryRow[],
  rowIndex: number,
  streamingGroup: number,
): ResponseGroup["summary"] {
  const { group } = rows[rowIndex];
  const lastOfGroup = rows[rowIndex + 1]?.group !== group;
  if (!lastOfGroup || group === streamingGroup || groups[group].interrupted) return null;
  return groups[group].summary;
}

function useReusedItems(items: readonly ConversationItem[]): readonly ConversationItem[] {
  const [built, setBuilt] = useState({ from: items, items });
  if (built.from === items) return built.items;
  const reused = reuseItems(built.items, items);
  setBuilt({ from: items, items: reused });
  return reused;
}

const selectBlocks = (state: LiveState) => state.blocks;
const selectRetry = (state: LiveState) => state.retry;
const NO_BLOCKS: readonly LiveBlock[] = [];

function LiveTail({
  sessionId,
  staticBlocks,
  staticTokens,
  cwd,
  working,
  thinkingSince,
  toolRunning,
  justSent,
  spaced,
  footer,
  compacting,
}: {
  sessionId?: string;
  staticBlocks: readonly LiveBlock[];
  staticTokens: number;
  cwd: string;
  working: boolean;
  thinkingSince: number | null;
  toolRunning: boolean;
  justSent: boolean;
  spaced: boolean;
  footer: boolean;
  compacting: boolean;
}) {
  const frozen = useContext(ConversationFrozen);
  const paused = frozen || sessionId === undefined;
  const liveBlocks = useAgentLiveSelect(sessionId ?? "", selectBlocks, paused);
  const liveTokens = useAgentLiveSelect(sessionId ?? "", turnTokens, paused);
  const retry = useAgentLiveSelect(sessionId ?? "", selectRetry, paused);
  const blocks = sessionId === undefined ? staticBlocks : liveBlocks;
  const tokens = sessionId === undefined ? staticTokens : liveTokens;
  const writing = blocks.some((block) => block.kind !== "thinking");
  const waitingForClaude = working && !writing && !toolRunning;
  const settledWorking = useSettled(waitingForClaude, THINKING_DELAY_MS);
  const showWorking = waitingForClaude && (justSent || settledWorking);
  const step = cn("enter-step", spaced && "mt-3");
  return (
    <>
      {working &&
        blocks
          .filter((block) => block.kind !== "thinking")
          .map((block) => (
            <div key={block.index} className={step}>
              <LiveBlockView block={block} cwd={cwd} live={!frozen} />
            </div>
          ))}
      {working && retry && (
        <div className={step}>
          <RetryRow retry={retry} />
        </div>
      )}
      {compacting && (
        <div className={step}>
          <BlockRow running verb="Compacting conversation" meta="esc to cancel" />
        </div>
      )}
      {showWorking && !footer && !retry && !compacting && (
        <div className={step}>
          <ThinkingLine since={thinkingSince} tokens={tokens} />
        </div>
      )}
    </>
  );
}

function isToolRow(item: ConversationItem | undefined) {
  return (
    item?.kind === "tool" ||
    item?.kind === "reads" ||
    item?.kind === "agents" ||
    item?.kind === "command"
  );
}

const stepGap = (tight: boolean) => (tight ? "mt-0.5" : "mt-3");

const isStepRow = (row: HistoryRow | undefined, items: readonly ConversationItem[]) =>
  row?.kind === "fold" || (row !== undefined && isToolRow(items[row.index]));

const tightAbove = (
  rows: readonly HistoryRow[],
  items: readonly ConversationItem[],
  rowIndex: number,
) => isStepRow(rows[rowIndex], items) && isStepRow(rows[rowIndex - 1], items);

function ResponseFooter({
  responseKey,
  summary,
  now,
  onViewChanges,
}: {
  responseKey: string;
  summary: NonNullable<ResponseGroup["summary"]>;
  now: number;
  onViewChanges?: () => void;
}) {
  const hovered = useResponseHovered(responseKey);
  return (
    <>
      {summary.changes && (
        <div className="mt-3">
          <TurnSummary
            files={summary.changes.files}
            diff={summary.changes.diff}
            onView={onViewChanges}
          />
        </div>
      )}
      <div className="mt-2">
        <ResponseActions
          text={summary.text}
          time={summary.at ? relativeTimeLong(summary.at, now) : ""}
          exact={summary.at ? exactTime(summary.at) : ""}
          visible={hovered}
        />
      </div>
    </>
  );
}

interface RowAnchor {
  index: number;
  top: number;
}

function firstVisibleRow(scroller: HTMLElement): RowAnchor | null {
  const top = scroller.getBoundingClientRect().top;
  for (const row of scroller.querySelectorAll<HTMLElement>("[data-index]")) {
    const rect = row.getBoundingClientRect();
    if (rect.bottom > top) return { index: Number(row.dataset.index), top: rect.top - top };
  }
  return null;
}

function restoreRow(scroller: HTMLElement, anchor: RowAnchor) {
  const row = scroller.querySelector(`[data-index="${anchor.index}"]`);
  if (!row) return;
  const top = row.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
  scroller.scrollTop += top - anchor.top;
}

const HISTORY_OVERSCAN = 8;
const ALWAYS_SHOWN_ROWS = 12;
const neverAdjustScroll = () => false;

function HistoryList({
  rows,
  heights,
  responseKeys,
  getItemKey,
  windowed,
  scrollerRef,
  renderRow,
}: {
  rows: readonly HistoryRow[];
  getItemKey: (index: number) => string;
  heights: readonly number[];
  responseKeys: readonly string[];
  windowed: boolean;
  scrollerRef: RefObject<HTMLDivElement | null>;
  renderRow: (index: number, entering: boolean) => ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [margin, setMargin] = useState(0);
  // oxlint-disable-next-line react/incompatible-library
  const virtualizer = useVirtualizer({
    count: rows.length,
    enabled: windowed,
    getScrollElement: () => scrollerRef.current,
    estimateSize: (index) => heights[index] ?? 0,
    getItemKey,
    overscan: HISTORY_OVERSCAN,
    scrollMargin: margin,
    initialRect: { width: 0, height: window.innerHeight },
    initialOffset: () => scrollerRef.current?.scrollTop ?? Number.MAX_SAFE_INTEGER,
  });
  // Chromium's scroll anchoring already holds the view as rows measure; adjusting here would double it.
  virtualizer.shouldAdjustScrollPositionOnItemSizeChange = neverAdjustScroll;
  const range = virtualizer.getVirtualItems();
  const from = windowed ? alwaysShownFrom(heights, ALWAYS_SHOWN_ROWS, window.innerHeight) : 0;
  // A row that unmounts drops out of the selection, so every row it spans stays mounted.
  const selected = useSelectedRows(listRef, windowed);

  useLayoutEffect(() => {
    const list = listRef.current;
    const scroller = scrollerRef.current;
    if (!windowed || !list || !scroller) return;
    const offset =
      list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    if (Math.abs(offset - margin) > 0.5) setMargin(offset);
  }, [windowed, rows, margin, scrollerRef]);

  const slots: WindowSlot[] = windowed
    ? windowSlots(
        shownIndexes(
          range.map((row) => row.index),
          from,
          rows.length,
          selected,
        ),
        (index) => virtualizer.measurementsCache[index],
        margin,
        margin + virtualizer.getTotalSize(),
      )
    : rows.map((_, index) => ({ kind: "row", index }));

  return (
    <div ref={listRef} className="flex flex-col">
      {slots.map((slot) =>
        slot.kind === "gap" ? (
          <div
            key={slot.key}
            aria-hidden
            className="shrink-0 [overflow-anchor:none]"
            style={{ height: slot.size }}
          />
        ) : (
          <div
            key={rows[slot.index].key}
            data-index={slot.index}
            data-response={responseKeys[slot.index]}
            ref={windowed ? virtualizer.measureElement : undefined}
            className={cn("-mx-3 flex flex-col px-3", !windowed && "-mb-2 pb-2")}
            style={
              windowed
                ? undefined
                : {
                    contentVisibility: "auto",
                    containIntrinsicBlockSize: `auto ${heights[slot.index]}px`,
                  }
            }
          >
            <RowId value={rows[slot.index].key}>{renderRow(slot.index, slot.index >= from)}</RowId>
          </div>
        ),
      )}
    </div>
  );
}

interface AgentConversationProps {
  searchable?: boolean;
  items: readonly ConversationItem[];
  inserts?: readonly ConversationInsert[];
  cwd: string;
  working: boolean;
  thinkingSince: number | null;
  sessionId?: string;
  frozen?: boolean;
  thinkingTokens?: number;
  liveBlocks?: readonly LiveBlock[];
  subagents?: Record<string, SubagentStep[]>;
  tasks?: TasksByCall;
  compacting?: boolean;
  interrupting?: boolean;
  exit?: AgentExit | null;
  offline?: boolean;
  endedAt?: number | null;
  context?: number | null;
  branch: string;
  base: string;
  moved?: BranchMove | null;
  branchStep?: string | null;
  sending?: readonly { id: string; text: string }[];
  queued?: readonly { id: string; text: string }[];
  onQueuedSend?: (id: string) => void;
  onQueuedEdit?: (id: string) => void;
  onQueuedCancel?: (id: string) => void;
  actions?: ConversationActions;
  footer?: ReactNode;
  foldTurns?: boolean;
  className?: string;
}

const NO_SUBAGENTS: Record<string, SubagentStep[]> = {};
const NO_ACTIONS: ConversationActions = {};
const NO_MESSAGES: readonly { id: string; text: string }[] = [];

function Conversation({
  items: builtItems,
  inserts = NO_INSERTS,
  cwd,
  working,
  thinkingSince,
  sessionId,
  frozen = false,
  thinkingTokens = 0,
  liveBlocks = NO_BLOCKS,
  subagents = NO_SUBAGENTS,
  tasks = NO_TASKS,
  compacting = false,
  interrupting = false,
  exit = null,
  offline = false,
  endedAt = null,
  context = null,
  branch,
  base,
  moved = null,
  branchStep = null,
  sending = NO_MESSAGES,
  queued = NO_MESSAGES,
  onQueuedSend,
  onQueuedEdit,
  onQueuedCancel,
  actions = NO_ACTIONS,
  searchable = false,
  footer,
  foldTurns = true,
  className,
}: AgentConversationProps) {
  const items = useReusedItems(builtItems);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const stuckRef = useRef(true);
  const lastTopRef = useRef(0);
  const anchorRef = useRef<RowAnchor | null>(null);
  const [searchQuery, setSearchQuery] = useState<string | null>(null);
  const search = useTextSearch(scrollerRef);
  const closeSearch = () => {
    setSearchQuery(null);
    search.reset();
  };
  const [searchFocus, setSearchFocus] = useState(0);
  useHotkey(
    "Mod+F",
    () => {
      const scroller = scrollerRef.current;
      if (scroller && !stuckRef.current) anchorRef.current = firstVisibleRow(scroller);
      setSearchQuery((query) => query ?? "");
      setSearchFocus((count) => count + 1);
    },
    { enabled: searchable },
  );
  const now = useClock(frozen ? null : 60_000);
  const [leftAt, setLeftAt] = useState<number | null>(null);
  const [moreAbove, setMoreAbove] = useState(false);
  const [seen, setSeen] = useState<ReadonlySet<string> | null>(null);
  const [seenFrozen, setSeenFrozen] = useState(frozen);
  if (seenFrozen !== frozen) {
    setSeenFrozen(frozen);
    if (!frozen && items.length > 0) setSeen(new Set(items.map((item) => item.id)));
  }
  if (seen === null && items.length > 0) setSeen(new Set(items.map((item) => item.id)));
  const [shownSending, setShownSending] = useState<ReadonlySet<string>>(new Set());
  const sendingTexts = new Set(sending.map((message) => message.text));
  if (sending.some((message) => !shownSending.has(message.text))) {
    setShownSending(new Set([...shownSending, ...sendingTexts]));
  }
  const entrance = (item: ConversationItem) => {
    if (
      !seen ||
      seen.has(item.id) ||
      item.kind === "text" ||
      item.kind === "divider" ||
      item.kind === "moved"
    )
      return undefined;
    if (item.kind === "user") return shownSending.has(item.text) ? undefined : "enter-message";
    return "enter-step";
  };
  const stickToBottom = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    if (stuckRef.current) scroller.scrollTop = scroller.scrollHeight;
    setMoreAbove(scroller.scrollTop > 0);
  };
  const jumpingRef = useRef(false);
  const cancelJump = () => {
    jumpingRef.current = false;
  };
  const jumpToLatest = () => {
    const scroller = scrollerRef.current;
    if (!scroller || scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 1) return;
    jumpingRef.current = true;
    const finish = () => {
      if (!jumpingRef.current) return;
      jumpingRef.current = false;
      stuckRef.current = true;
      scroller.scrollTop = scroller.scrollHeight;
    };
    scroller.addEventListener("scrollend", finish, { once: true });
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: "smooth" });
  };
  const last = items.at(-1);
  const turnStart = items.findLastIndex((item) => item.kind === "user");
  const hasFooter = Boolean(footer);
  const groups = useMemo(() => responseGroups(items, cwd), [items, cwd]);
  const streamingGroup = (working || interrupting) && sending.length === 0 ? groups.length - 1 : -1;
  const liveGroup =
    (working || interrupting || hasFooter) && sending.length === 0 ? groups.length - 1 : -1;
  const runningKey = Object.entries(tasks)
    .filter(([, task]) => task.status === "running")
    .map(([callId]) => callId)
    .sort()
    .join(" ");
  const runningCalls = useMemo(
    () => new Set(runningKey ? runningKey.split(" ") : []),
    [runningKey],
  );
  const rows = useMemo(
    () =>
      historyRows(
        items,
        groups.map((group) => group.indices),
        { cwd, enabled: foldTurns, liveGroup, runningCalls },
      ),
    [items, groups, cwd, foldTurns, liveGroup, runningCalls],
  );
  const [rowMemory] = useState(() => new Map<string, unknown>());
  const releaseBottom = useCallback(() => {
    stuckRef.current = false;
  }, []);
  const liveTurn = liveGroup >= 0 ? lastFoldKey(items, groups[liveGroup].indices) : null;
  const [trackedLiveTurn, setTrackedLiveTurn] = useState(liveTurn);
  if (trackedLiveTurn !== liveTurn) {
    // A turn that ends while you read further up stays open instead of folding under you.
    if (trackedLiveTurn && leftAt !== null)
      rememberRowState(rowMemory, trackedLiveTurn, "open", true);
    setTrackedLiveTurn(liveTurn);
  }
  const insertsAfter = useMemo(
    () => rowInserts(rows, insertsAfterItems(inserts, items)),
    [rows, inserts, items],
  );
  const footerAt = (rowIndex: number) => rowFooter(groups, rows, rowIndex, streamingGroup);
  const responseKeys = useMemo(() => rows.map((row) => groups[row.group].key), [rows, groups]);
  const heights = useMemo(
    () =>
      rows.map((row, rowIndex) => {
        const summary = rowFooter(groups, rows, rowIndex, streamingGroup);
        return estimateRowHeight(row.kind === "fold" ? "fold" : items[row.index], {
          gap: rowIndex === 0 ? 0 : tightAbove(rows, items, rowIndex) ? 2 : 12,
          inserts: insertsAfter.get(rowIndex)?.length ?? 0,
          summary: summary !== null,
          changes: Boolean(summary?.changes),
        });
      }),
    [rows, items, groups, insertsAfter, streamingGroup],
  );
  const getItemKey = useCallback((index: number) => rows[index].key, [rows]);
  const wantsWindow = items.length > WINDOW_AFTER_ITEMS && searchQuery === null;
  const [windowed, setWindowed] = useState(wantsWindow);
  if (windowed !== wantsWindow && (!wantsWindow || leftAt === null)) setWindowed(wantsWindow);
  const [hover] = useState(createHoverStore);
  const searchNeedle = searchQuery?.trim() ?? "";
  const searchHitKeys = useMemo(
    () =>
      searchNeedle
        ? rows
            .filter(
              (row) =>
                row.kind === "fold" &&
                foldMatches(
                  row.indices.map((index) => items[index]),
                  searchNeedle,
                  cwd,
                ),
            )
            .map((row) => row.key)
            .join("\n")
        : "",
    [rows, items, searchNeedle, cwd],
  );
  const searchHits = useMemo(() => new Set(searchHitKeys.split("\n")), [searchHitKeys]);
  const runSearch = useEffectEvent((query: string) => search.search(query));
  const revealSearch = useEffectEvent(() => search.reveal());
  useEffect(() => {
    if (searchQuery === null) return;
    runSearch(searchQuery);
    if (!searchHitKeys) return;
    const timer = setTimeout(revealSearch, EXPAND_MS);
    return () => clearTimeout(timer);
  }, [searchQuery, searchHitKeys]);
  const renderRow = (rowIndex: number, entering: boolean) => {
    const row = rows[rowIndex];
    const summary = footerAt(rowIndex);
    const itemProps = {
      cwd,
      live: working && (row.kind === "fold" ? row.indices[0] : row.index) > turnStart,
      subagents,
      tasks,
      branch,
      base,
      actions,
    };
    return (
      <>
        <div
          className={cn(
            "flex flex-col",
            rowIndex > 0 && stepGap(tightAbove(rows, items, rowIndex)),
            entering && row.kind === "item" && entrance(items[row.index]),
          )}
        >
          {row.kind === "fold" ? (
            <FoldBlock
              fold={row}
              items={items}
              searchHit={searchHits.has(row.key)}
              onExpand={releaseBottom}
              {...itemProps}
            />
          ) : (
            <Item item={items[row.index]} {...itemProps} />
          )}
        </div>
        {insertsAfter.get(rowIndex)?.map((insert) => (
          <div key={insert.id} className="mt-3 flex flex-col">
            {insert.node}
          </div>
        ))}
        {summary && (
          <ResponseFooter
            responseKey={responseKeys[rowIndex]}
            summary={summary}
            now={now}
            onViewChanges={actions.onViewChanges}
          />
        )}
      </>
    );
  };
  const spaced = items.length > 0;

  const sentCount = useRef(sending.length + queued.length);
  useLayoutEffect(() => {
    const count = sending.length + queued.length;
    if (count > sentCount.current) stuckRef.current = true;
    sentCount.current = count;
  }, [sending.length, queued.length]);
  useLayoutEffect(stickToBottom, [
    rows,
    hasFooter,
    sending.length,
    queued.length,
    exit,
    compacting,
    offline,
    endedAt,
    moved,
    branchStep,
  ]);

  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const anchor = anchorRef.current;
    anchorRef.current = null;
    if (scroller && anchor && !stuckRef.current) restoreRow(scroller, anchor);
  }, [windowed]);

  const contentRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    const content = contentRef.current;
    if (!scroller || !content) return;
    const keepAtBottom = new ResizeObserver(() => {
      if (stuckRef.current) scroller.scrollTop = scroller.scrollHeight;
    });
    keepAtBottom.observe(content);
    keepAtBottom.observe(scroller);
    return () => keepAtBottom.disconnect();
  }, []);

  return (
    <ConversationFrozen value={frozen}>
      <div className={cn("relative flex min-h-0 flex-1 flex-col", className)}>
        {searchQuery !== null && (
          <ConversationSearch
            query={searchQuery}
            focusRequest={searchFocus}
            current={search.current}
            total={search.total}
            onQueryChange={setSearchQuery}
            onStep={(delta) => search.step(searchQuery, delta)}
            onClose={closeSearch}
          />
        )}
        <div
          ref={scrollerRef}
          onWheel={cancelJump}
          onPointerDown={cancelJump}
          onScroll={(event) => {
            const scroller = event.currentTarget;
            const atBottom =
              scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight <
              STICK_THRESHOLD_PX;
            // Content can grow between a programmatic scroll and its event; only scrolling up unsticks.
            const scrolledUp = scroller.scrollTop < lastTopRef.current - 1;
            lastTopRef.current = scroller.scrollTop;
            if (atBottom) stuckRef.current = true;
            else if (scrolledUp) stuckRef.current = false;
            setMoreAbove(scroller.scrollTop > 0);
            if (stuckRef.current && leftAt !== null) setLeftAt(null);
            if (!stuckRef.current && leftAt === null) setLeftAt(items.length);
            if (stuckRef.current && !atBottom) scroller.scrollTop = scroller.scrollHeight;
          }}
          style={{ maskImage: edgeMask(moreAbove, leftAt !== null) }}
          className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-[18px] pt-4 pb-2.5 select-text [cursor:default]"
        >
          <div
            ref={contentRef}
            onPointerOver={(event) => hover.set(responseKeyAt(event.target))}
            onPointerLeave={(event) => event.pointerType === "mouse" && hover.set(null)}
            className="mx-auto mt-auto flex w-full max-w-(--chat-width) flex-col"
          >
            <HoveredResponse value={hover}>
              <RowMemory value={rowMemory}>
                <HistoryList
                  rows={rows}
                  heights={heights}
                  responseKeys={responseKeys}
                  getItemKey={getItemKey}
                  windowed={windowed}
                  scrollerRef={scrollerRef}
                  renderRow={renderRow}
                />
              </RowMemory>
            </HoveredResponse>
            {moved && (
              <div className={cn("enter-step", spaced && "mt-3")}>
                <MovedDivider branch={moved.branch} base={moved.base} />
              </div>
            )}
            {sending.map((message) => (
              <div key={message.id} className="enter-message mt-3 flex flex-col">
                <UserMessage text={message.text} cwd={cwd} onOpenUrl={actions.onOpenUrl} />
              </div>
            ))}
            {queued.map((message) => (
              <div key={message.id} className="enter-message mt-3 flex flex-col">
                <QueuedMessage
                  onSendNow={() => onQueuedSend?.(message.id)}
                  onEdit={() => onQueuedEdit?.(message.id)}
                  onCancel={() => onQueuedCancel?.(message.id)}
                >
                  <QueuedText text={message.text} cwd={cwd} />
                </QueuedMessage>
              </div>
            ))}
            {interrupting && !working && (
              <div className={cn(spaced && "mt-3")}>
                <SystemDivider>Interrupted by you</SystemDivider>
              </div>
            )}
            <LiveTail
              sessionId={sessionId}
              staticBlocks={liveBlocks}
              staticTokens={thinkingTokens}
              cwd={cwd}
              working={working}
              thinkingSince={thinkingSince}
              toolRunning={last?.kind === "tool" && !last.call.result}
              justSent={sending.length > 0 || last?.kind === "user"}
              spaced={spaced}
              footer={hasFooter}
              compacting={compacting}
            />
            {branchStep && (
              <div key={branchStep} className={cn("enter-fade", spaced && "mt-3")}>
                <WorkingLine>{branchStep}</WorkingLine>
              </div>
            )}
            {offline && (
              <div className={cn("enter-step", spaced && "mt-3")}>
                <SystemRow
                  kind="offline"
                  title="You're offline"
                  description="Claude keeps working locally. Links and connectors wait."
                  actions={[{ label: "Retry", primary: true, onClick: actions.onRetryOnline }]}
                />
              </div>
            )}
            {endedAt !== null && !working && !exit && (
              <div className={cn("enter-step", spaced && "mt-3")}>
                <SystemRow
                  kind="ended"
                  title={`This session ended ${relativeTimeLong(endedAt, now)}`}
                  description="Resume to keep the conversation and context."
                  actions={[
                    { label: "Start fresh", onClick: actions.onStartFresh },
                    { label: "Resume", primary: true, onClick: actions.onResume },
                  ]}
                />
              </div>
            )}
            {exit && !working && (
              <div className={cn("enter-step", spaced && "mt-3")}>
                <ExitRow
                  exit={exit}
                  onRestart={actions.onRestart}
                  onCloseTask={actions.onCloseTask}
                />
              </div>
            )}
            {!working && !footer && context !== null && context >= CONTEXT_WARNING && (
              <div className={cn("enter-step", spaced && "mt-3")}>
                <ContextMeter percent={context} onCompact={actions.onCompact} />
              </div>
            )}
            {footer && <div className={cn("enter-step", spaced && "mt-3")}>{footer}</div>}
          </div>
        </div>
        {leftAt !== null && (
          <JumpToLatest
            newSteps={Math.max(0, items.length - leftAt)}
            needsYou={Boolean(footer)}
            onClick={jumpToLatest}
            className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2"
          />
        )}
      </div>
    </ConversationFrozen>
  );
}

export const AgentConversation = memo(Conversation, (previous, next) =>
  Boolean(previous.frozen && next.frozen),
);

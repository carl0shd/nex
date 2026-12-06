import { useEffect, useState } from "react";
import { GitBranch, House, MessageSquare, ShieldCheck } from "lucide-react";
import type { ClaudeSessionInfo } from "@native/agents/claude-sessions";
import type { SavedAgent } from "@native/db/types";
import { AgentLogo } from "@/components/atoms/agent-logo";
import type { Attachment } from "@/components/composer/attachments";
import { EFFORTS, type Effort } from "@/components/composer/effort";
import type { ModelOption } from "@/components/composer/model-menu";
import { MODELS, resolveModel } from "@/components/composer/models";
import type { PermissionMode } from "@/components/composer/permission-menu";
import type { AgentChoice, AgentOption } from "@/components/new-task/agent-picker";
import type { FieldPillContent } from "@/components/new-task/field-pill";
import {
  PERSONAL_PLACE,
  type NewTaskProject,
  type PlaceChoice,
  type PlaceWorkspace,
} from "@/components/new-task/place-pickers";
import { WorkspaceMonogram } from "@/components/atoms/entity-chip";
import { SavedAgentTile } from "@/components/agents/saved-agent-tile";
import type { WorktreeFile } from "@/lib/composer-pickers";
import { PERMISSION_LABEL, PERMISSION_MODES } from "@/lib/permission-modes";
import { taskBranchName } from "@/lib/task-branch";
import { useClaudeSessions } from "@/hooks/use-claude-sessions";
import type { NewTaskMode } from "@/stores/new-task.store";

const NO_SESSIONS: readonly ClaudeSessionInfo[] = [];
const NO_FILES: readonly WorktreeFile[] = [];
const NO_WORKSPACES: readonly PlaceWorkspace[] = [];
const NO_SAVED_AGENTS: readonly SavedAgent[] = [];

export interface NewTaskDraft {
  message: string;
  project: string | null;
  workspace: string;
  worktree: boolean;
  base: string;
  branch: string;
  agent: AgentChoice;
  savedAgent: string | null;
  model: string;
  effort: Effort;
  mode: PermissionMode;
  environment: boolean;
  attachments: readonly Attachment[];
  resume: ClaudeSessionInfo | null;
}

export type NewKind = "task" | "chat";

export type TaskPicker = "project" | "base" | "agent" | "model" | "mode" | "session";

export const TASK_PICKERS: readonly TaskPicker[] = ["project", "base", "agent", "model", "mode"];

type FieldDefaults = { model: string; effort: Effort; mode: PermissionMode };

export interface TaskFieldOptions {
  projects: readonly NewTaskProject[];
  workspaces?: readonly PlaceWorkspace[];
  agents: readonly AgentOption[];
  savedAgents?: readonly SavedAgent[];
  models?: readonly ModelOption[];
  mode?: NewTaskMode;
  defaultProject?: string | null;
  defaultWorkspace?: string;
  defaultSavedAgent?: string | null;
  defaults?: FieldDefaults;
}

const files = new Map<string, WorktreeFile[]>();

function useProjectFiles(path: string | undefined): readonly WorktreeFile[] {
  const [, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void window.api
      .listWorktreeFiles(path)
      .then((entries) => {
        files.set(
          path,
          entries.filter((entry) => entry.type === "file").map((entry) => ({ path: entry.path })),
        );
        if (!cancelled) setVersion((version) => version + 1);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [path]);
  return (path && files.get(path)) || NO_FILES;
}

const asEffort = (value: string, fallback: Effort): Effort =>
  (EFFORTS as readonly string[]).includes(value) ? (value as Effort) : fallback;

const asMode = (value: string, fallback: PermissionMode): PermissionMode =>
  (PERMISSION_MODES as readonly string[]).includes(value) ? (value as PermissionMode) : fallback;

function agentSettings(
  saved: SavedAgent | undefined,
  models: readonly ModelOption[],
  defaults: FieldDefaults | undefined,
) {
  const modelId = saved?.model || defaults?.model;
  return {
    model:
      (modelId ? resolveModel(models, modelId)?.id : undefined) ??
      models[1]?.id ??
      models[0]?.id ??
      "",
    effort: asEffort(saved?.effort ?? "", defaults?.effort ?? "high"),
    mode: asMode(saved?.mode ?? "", defaults?.mode ?? "auto"),
  };
}

function initialPlace(
  options: TaskFieldOptions,
  saved: SavedAgent | undefined,
): { project: NewTaskProject | null; workspace: string } {
  const { projects, workspaces = NO_WORKSPACES, mode = "task", defaultProject } = options;
  const byId = (id: string | null | undefined) =>
    id ? (projects.find((project) => project.id === id) ?? null) : null;
  const project = saved
    ? byId(saved.projectId)
    : defaultProject === null
      ? null
      : (byId(defaultProject) ?? (mode === "chat" ? null : (projects[0] ?? null)));
  const workspace =
    saved?.workspaceId ??
    project?.workspace.id ??
    workspaces.find((item) => item.id === options.defaultWorkspace)?.id ??
    workspaces[0]?.id ??
    projects[0]?.workspace.id ??
    "";
  return { project, workspace };
}

export function useTaskFields(options: TaskFieldOptions) {
  const {
    projects,
    workspaces = NO_WORKSPACES,
    agents,
    savedAgents = NO_SAVED_AGENTS,
    models = MODELS,
    mode: dialogMode = "task",
    defaultSavedAgent,
    defaults,
  } = options;
  const [initial] = useState(() => {
    const saved = savedAgents.find((agent) => agent.id === defaultSavedAgent);
    return { saved, ...initialPlace(options, saved), ...agentSettings(saved, models, defaults) };
  });
  const [project, setProjectId] = useState<string | null>(initial.project?.id ?? null);
  const [workspace, setWorkspace] = useState(initial.workspace);
  const [worktree, setWorktree] = useState(dialogMode === "task");
  const [base, setBase] = useState(initial.project?.branches[0] ?? "main");
  const [savedAgent, setSavedAgent] = useState<string | null>(initial.saved?.id ?? null);
  const claude = agents.find((option) => option.id === "claude") ?? agents[0];
  const [agent, setAgentChoice] = useState<AgentChoice>({
    agent: claude?.id ?? "claude",
    account: initial.saved?.accountId ?? claude?.accounts?.[0]?.id,
  });
  const [model, setModel] = useState(initial.model);
  const [effort, setEffort] = useState<Effort>(initial.effort);
  const [mode, setMode] = useState<PermissionMode>(initial.mode);
  const [environment, setEnvironment] = useState(true);
  const [open, setOpen] = useState<TaskPicker | null>(null);
  const [resume, setResume] = useState<ClaudeSessionInfo | null>(null);

  const current = projects.find((item) => item.id === project) ?? null;
  const chosenAgent = savedAgents.find((item) => item.id === savedAgent);
  const place = workspaces.find((item) => item.id === workspace) ?? current?.workspace ?? null;
  const personal = !current && workspace === PERSONAL_PLACE;
  const isRepo = (current?.branches.length ?? 0) > 0;
  const startsTask = Boolean(current) && !chosenAgent && (!isRepo || worktree);
  const sessions = useClaudeSessions(chosenAgent ? undefined : current?.id) ?? NO_SESSIONS;
  const projectFiles = useProjectFiles(current?.path);
  const shownAgents = startsTask ? agents : agents.filter((option) => option.id !== "shell");
  const runAgent: AgentChoice =
    startsTask || agent.agent !== "shell"
      ? agent
      : { agent: claude?.id ?? "claude", account: claude?.accounts?.[0]?.id };
  const currentAgent = agents.find((option) => option.id === runAgent.agent);
  const account = currentAgent?.accounts?.find((item) => item.id === runAgent.account);
  const agentName = currentAgent?.shortName ?? currentAgent?.name ?? "";
  const modes =
    models.find((option) => option.id === model)?.autoMode === false
      ? PERMISSION_MODES.filter((option) => option !== "auto")
      : PERMISSION_MODES;

  const pills: Record<TaskPicker, FieldPillContent> = {
    project: current
      ? { icon: <WorkspaceMonogram workspace={current.workspace} />, label: current.name }
      : personal
        ? { icon: <House width={12} height={12} strokeWidth={2} />, label: "Personal" }
        : {
            icon: <MessageSquare width={12} height={12} strokeWidth={2} />,
            label: "No project",
            trailing: place && workspaces.length > 1 && (
              <>
                <span className="text-ink-5">·</span>
                <WorkspaceMonogram workspace={place} size="xs" />
              </>
            ),
          },
    base: {
      shrink: true,
      icon: <GitBranch width={12} height={12} strokeWidth={2} />,
      label: base,
    },
    agent: chosenAgent
      ? {
          icon: <SavedAgentTile icon={chosenAgent.icon} color={chosenAgent.color} size={16} />,
          label: chosenAgent.name,
        }
      : {
          icon: <AgentLogo agent={runAgent.agent} size={16} />,
          label: account && (currentAgent?.accounts?.length ?? 0) > 1 ? account.name : agentName,
        },
    model: { label: models.find((option) => option.id === model)?.name ?? "" },
    mode: {
      icon: <ShieldCheck width={12} height={12} strokeWidth={2} />,
      label: PERMISSION_LABEL[mode],
    },
    session: {
      shrink: Boolean(resume),
      icon: <MessageSquare width={11} height={11} strokeWidth={2.25} className="ml-px" />,
      label: resume ? resume.title : "New chat",
    },
  };

  const chooseSavedAgent = (id: string) => {
    const saved = savedAgents.find((item) => item.id === id);
    if (!saved) return;
    const settings = agentSettings(saved, models, defaults);
    const home = projects.find((item) => item.id === saved.projectId) ?? null;
    setSavedAgent(saved.id);
    setProjectId(home?.id ?? null);
    setWorkspace(saved.workspaceId);
    setBase(home?.branches[0] ?? "main");
    setResume(null);
    setAgentChoice({ agent: claude?.id ?? "claude", account: saved.accountId ?? agent.account });
    setModel(settings.model);
    setEffort(settings.effort);
    setMode(settings.mode);
  };

  return {
    projects,
    workspaces,
    agents: shownAgents,
    savedAgents: savedAgents.filter((item) =>
      workspaces.length ? workspaces.some((space) => space.id === item.workspaceId) : true,
    ),
    models,
    project,
    workspace: place?.id ?? workspace,
    place: { project, workspace: place?.id ?? workspace } satisfies PlaceChoice,
    setPlace: (choice: PlaceChoice) => {
      const next = projects.find((item) => item.id === choice.project) ?? null;
      setProjectId(next?.id ?? null);
      setWorkspace(choice.workspace);
      setBase(next?.branches[0] ?? "main");
      setResume(null);
      if (chosenAgent && chosenAgent.workspaceId !== choice.workspace) setSavedAgent(null);
    },
    sessions,
    resume,
    setResume,
    base,
    setBase,
    agent: runAgent,
    setAgent: (choice: AgentChoice) => {
      setSavedAgent(null);
      setAgentChoice(choice);
    },
    savedAgent: chosenAgent?.id ?? null,
    chooseSavedAgent,
    model,
    setModel,
    effort,
    setEffort,
    mode,
    setMode,
    modes,
    worktree,
    setWorktree,
    showsWorktree: isRepo && !chosenAgent,
    kind: (startsTask ? "task" : "chat") as NewKind,
    canStartTask: projects.length > 0,
    setKind: (next: NewKind) => {
      if (next === "task") {
        setSavedAgent(null);
        setWorktree(true);
        if (current) return;
        const first =
          projects.find((item) => item.workspace.id === (place?.id ?? workspace)) ?? projects[0];
        if (!first) return;
        setProjectId(first.id);
        setWorkspace(first.workspace.id);
        setBase(first.branches[0] ?? "main");
        setResume(null);
        return;
      }
      setWorktree(false);
      if (current && !isRepo) setProjectId(null);
    },
    showsBase: startsTask && isRepo,
    startsTask,
    environment,
    setEnvironment,
    hasEnvironment: startsTask && Boolean(current?.environment),
    files: projectFiles,
    current,
    ready: Boolean(current || place || personal),
    pills,
    open,
    setOpen,
    branchFor: (message: string) => taskBranchName(message, current?.branchPrefix),
    draft: (message: string, attachments: readonly Attachment[] = []): NewTaskDraft => ({
      message,
      project: current?.id ?? null,
      workspace: current?.workspace.id ?? place?.id ?? workspace,
      worktree: startsTask,
      base,
      branch: taskBranchName(message, current?.branchPrefix),
      agent: runAgent,
      savedAgent: chosenAgent?.id ?? null,
      model,
      effort,
      mode,
      environment: !startsTask || !current?.environment || environment,
      attachments,
      resume,
    }),
  };
}

export type TaskFields = ReturnType<typeof useTaskFields>;

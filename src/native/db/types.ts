export interface Workspace {
  id: string;
  name: string;
  color: string;
  icon: string;
  customImage: string | null;
  sortOrder: number;
  archived: boolean;
  collapsed: boolean;
  brain: string | null;
  kind: "team" | "personal";
  createdAt: string;
}

export interface CreateWorkspaceInput {
  name: string;
  color: string;
  icon?: string;
  customImage?: string | null;
}

export interface UpdateWorkspaceInput {
  name?: string;
  color?: string;
  icon?: string;
  customImage?: string | null;
  sortOrder?: number;
  archived?: boolean;
  collapsed?: boolean;
  brain?: string | null;
}

export interface ProjectSetup {
  install: { on: boolean; command: string };
  copy: { on: boolean; files: string[] };
  script: { on: boolean; path: string };
}

export type EnvServiceKind = "image" | "app" | "build";

export interface EnvBuild {
  context: string;
  dockerfile: string;
  target?: string;
  args?: Record<string, string>;
  contexts?: Record<string, string>;
  ssh?: boolean;
}

export interface EnvMount {
  source: string;
  target: string;
  readOnly?: boolean;
}

export interface EnvHostPort {
  host: number;
  container: number;
}

export interface EnvServiceDef {
  name: string;
  kind: EnvServiceKind;
  image: string;
  build?: EnvBuild;
  entrypoint?: string;
  command?: string;
  workdir?: string;
  mounts?: EnvMount[];
  volumes?: string[];
  ports: number[];
  hostPorts?: EnvHostPort[];
  env: Record<string, string>;
  envFiles?: string[];
  data?: { path: string };
  dependsOn: string[];
  ready?: { command?: string[]; port?: number };
  seed?: { file: string };
  memoryMb: number;
}

export interface EnvPrepareStep {
  service: string;
  command: string;
}

export interface ProjectEnvironment {
  services: EnvServiceDef[];
  compose?: { files: string[] };
  prepare?: EnvPrepareStep[];
  taskPrepare?: EnvPrepareStep[];
  source: "detected" | "edited";
  detectedFrom: string[];
  warnings: string[];
}

export type ProjectKind = "code" | "general";

export interface Project {
  id: string;
  workspaceId: string;
  kind: ProjectKind;
  name: string;
  path: string;
  branchPrefix: string;
  baseBranch: string;
  pullBase: boolean;
  setup: ProjectSetup | null;
  environment: ProjectEnvironment | null;
  quickCommands: QuickCommand[];
  brain: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface QuickCommand {
  name: string;
  command: string;
}

export interface CreateProjectInput {
  workspaceId: string;
  name: string;
  path: string;
  branchPrefix?: string;
  baseBranch?: string;
  pullBase?: boolean;
  setup?: ProjectSetup | null;
  environment?: ProjectEnvironment | null;
  quickCommands?: QuickCommand[];
}

export interface UpdateProjectInput {
  name?: string;
  path?: string;
  branchPrefix?: string;
  baseBranch?: string;
  pullBase?: boolean;
  setup?: ProjectSetup | null;
  environment?: ProjectEnvironment | null;
  quickCommands?: QuickCommand[];
  brain?: string | null;
  sortOrder?: number;
}

export interface Agent {
  id: string;
  name: string;
  slug: string;
  command: string;
  defaultConfigDir: string;
  configEnvVar: string;
  args: string[];
  resumeArgs: string[];
  skipPermissionsArgs: string[];
  builtin: boolean;
  createdAt: string;
}

export interface CreateAgentInput {
  name: string;
  slug: string;
  command: string;
  defaultConfigDir?: string;
  configEnvVar?: string;
  args?: string[];
  resumeArgs?: string[];
  skipPermissionsArgs?: string[];
}

export interface UpdateAgentInput {
  name?: string;
  command?: string;
  args?: string[];
  resumeArgs?: string[];
  skipPermissionsArgs?: string[];
}

export interface AgentAccount {
  id: string;
  agentId: string;
  name: string;
  configDir: string;
  isDefault: boolean;
  email: string | null;
  color: string | null;
  createdAt: string;
}

export interface CreateAgentAccountInput {
  agentId: string;
  name: string;
  configDir: string;
  isDefault?: boolean;
  email?: string | null;
  color?: string | null;
}

export interface UpdateAgentAccountInput {
  name?: string;
  email?: string | null;
  configDir?: string;
  isDefault?: boolean;
}

export type SessionStatus = "active" | "done" | "pr";
export type SessionKind = "worktree" | "folder" | "chat";
export type RunTrigger = "manual" | "schedule" | "interval";
export type RunResult = "quiet" | "attention";

export type PanelLayout = Record<string, number>;

export interface Session {
  id: string;
  projectId: string;
  agentId: string | null;
  accountId: string | null;
  name: string;
  title: string;
  branch: string;
  baseBranch: string;
  worktreePath: string;
  notesPath: string;
  symlinks: string[];
  status: SessionStatus;
  opens: number;
  createdAt: string;
  lastOpened: string;
  diffVisible: boolean;
  notesVisible: boolean;
  verticalLayout: PanelLayout | null;
  horizontalLayout: PanelLayout | null;
  sortOrder: number;
  width: number;
  envSlug: string;
  envOff: boolean;
  minimized: boolean;
  kind: SessionKind;
  parentId: string | null;
  savedAgentId: string | null;
  runTrigger: RunTrigger | null;
  runResult: RunResult | null;
  runLate: boolean;
  runSeen: boolean;
  archived: boolean;
  archivedAt: string | null;
}

export interface CreateSessionInput {
  id?: string;
  kind?: SessionKind;
  projectId: string;
  agentId?: string;
  accountId?: string;
  name: string;
  title?: string;
  branch: string;
  baseBranch: string;
  worktreePath: string;
  notesPath?: string;
  symlinks?: string[];
  envOff?: boolean;
  parentId?: string;
  savedAgentId?: string;
  runTrigger?: RunTrigger;
  runLate?: boolean;
}

export interface UpdateSessionInput {
  title?: string;
  accountId?: string;
  status?: SessionStatus;
  opens?: number;
  lastOpened?: string;
  diffVisible?: boolean;
  notesVisible?: boolean;
  verticalLayout?: PanelLayout | null;
  horizontalLayout?: PanelLayout | null;
  width?: number;
  minimized?: boolean;
  branch?: string;
  runResult?: RunResult | null;
  runSeen?: boolean;
  savedAgentId?: string | null;
}

export type StartWorkStep =
  | { step: "fetch"; base: string }
  | { step: "worktree"; branch: string }
  | { step: "submodules" }
  | { step: "files" };

export type BranchStep = { step: "naming" } | StartWorkStep | { step: "moving" };

export interface BranchProgress {
  sessionId: string;
  step: BranchStep | null;
}

export interface SessionMove {
  sessionId: string;
  branch: string;
  base: string;
}

export interface StartWorkInput {
  projectId: string;
  name: string;
  title?: string;
  agentId?: string;
  accountId?: string;
  baseBranch?: string;
  prompt?: string;
  agentSettings?: { model: string; effort: string; mode: string };
  environment?: boolean;
  resumeClaudeSession?: { id: string; title: string; updatedAt: number; path: string };
}

export interface StartChatInput {
  workspaceId: string;
  projectId?: string;
  title?: string;
  agentId?: string;
  accountId?: string;
  prompt?: string;
  agentSettings?: { model: string; effort: string; mode: string };
  savedAgentId?: string;
  parentId?: string;
  runTrigger?: RunTrigger;
  runLate?: boolean;
  resumeClaudeSession?: StartWorkInput["resumeClaudeSession"];
}

export interface CloneAgentAccountInput {
  agentId: string;
  name: string;
  copyConfig?: boolean;
}

export type TerminalStatus = "idle" | "running" | "waiting";
export type TerminalType = "agent" | "shell";

export interface Terminal {
  id: string;
  sessionId: string;
  name: string;
  command: string | null;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  isPrimary: boolean;
  sortOrder: number;
  status: TerminalStatus | null;
  type: TerminalType;
  runCommand: string | null;
  agentSessionId: string | null;
  createdAt: string;
}

export interface CreateTerminalInput {
  sessionId: string;
  name: string;
  command?: string | null;
  args?: string[];
  cwd: string;
  env?: Record<string, string>;
  isPrimary?: boolean;
  type?: TerminalType;
  runCommand?: string | null;
}

export interface UpdateTerminalInput {
  name?: string;
  sortOrder?: number;
}

export type InterfaceSize = "compact" | "default" | "large";
export type MotionPreference = "system" | "reduce" | "full";
export type HomeScene = "time" | "dawn" | "day" | "dusk" | "night" | "off";
export type TaskGrouping = "none" | "workspace";
export type TabScope = "all" | "workspace";
export type TerminalCursor = "block" | "bar" | "underline";

export interface Preferences {
  ide: string;
  dockWidth: number;
  terminalApp: string;
  quitWithAgents: "ask" | "quit";
  confirmClose: boolean;
  interfaceSize: InterfaceSize;
  codeFontSize: string;
  reduceTransparency: boolean;
  motion: MotionPreference;
  homeScene: HomeScene;
  taskGrouping: TaskGrouping;
  tabScope: TabScope;
  notifyNeedsYou: boolean;
  notifyFinished: boolean;
  notifyErrors: boolean;
  notifyUsage: boolean;
  sound: string;
  onlyInBackground: boolean;
  dockBadge: boolean;
  shortcuts: Record<string, string>;
  model: string;
  effort: string;
  permissions: string;
  extraArgs: string;
  shell: string;
  cursor: TerminalCursor;
  scrollback: string;
  copyOnSelect: boolean;
  optionAsMeta: boolean;
  diffView: "unified" | "split";
  spellcheck: boolean;
  showUsage: boolean;
  warnAt: string;
  dailyAlert: string;
  envMemory: string;
  envRunAtMost: string;
  envPauseAfter: string;
  envStartOnCreate: boolean;
  keepInMenuBar: boolean;
  openAtLogin: boolean;
}

export interface SavedAgent {
  id: string;
  workspaceId: string;
  name: string;
  icon: string;
  color: string;
  instructions: string;
  model: string;
  effort: string;
  mode: string;
  mcpServers: string[] | null;
  projectId: string | null;
  accountId: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type SavedAgentFields = Pick<
  SavedAgent,
  | "name"
  | "icon"
  | "color"
  | "instructions"
  | "model"
  | "effort"
  | "mode"
  | "mcpServers"
  | "projectId"
  | "accountId"
>;
export type CreateSavedAgentInput = {
  workspaceId: string;
  name: string;
} & Partial<SavedAgentFields>;
export type UpdateSavedAgentInput = Partial<SavedAgentFields> & { sortOrder?: number };
export type AgentDraft = Partial<SavedAgentFields> & {
  workspaceId?: string;
  schedules?: AgentScheduleInput[];
};

export type ScheduleRule =
  | { type: "weekly"; weekdays: number[]; time: string }
  | { type: "every"; minutes: number };

export interface AgentSchedule {
  id: string;
  agentId: string;
  kind: "schedule" | "interval";
  rule: ScheduleRule;
  prompt: string;
  nextRunAt: string | null;
  lastRunAt: string | null;
  enabled: boolean;
}

export type AgentScheduleInput = Pick<AgentSchedule, "kind" | "rule" | "prompt" | "enabled"> & {
  id?: string;
};

export interface RunSavedAgentInput {
  agentId: string;
  message: string;
  content?: string | Record<string, unknown>[];
  title?: string;
  agentSettings?: { model: string; effort: string; mode: string };
  projectId?: string | null;
  parentId?: string;
  trigger?: RunTrigger;
  late?: boolean;
}

export interface MemorySettings {
  enabled: boolean;
  personal: string | null;
  version: string | null;
  ownMemory: boolean;
}

export interface Workspace {
  id: string;
  name: string;
  color: string;
  icon: string;
  customImage: string | null;
  sortOrder: number;
  archived: boolean;
  collapsed: boolean;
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

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  path: string;
  branchPrefix: string;
  baseBranch: string;
  pullBase: boolean;
  setup: ProjectSetup | null;
  environment: ProjectEnvironment | null;
  quickCommands: QuickCommand[];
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
  keychainService: string | null;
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
  keychainService?: string | null;
}

export type SessionStatus = "active" | "done" | "pr";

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
}

export interface CreateSessionInput {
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
export type TerminalCursor = "block" | "bar" | "underline";

export interface Preferences {
  ide: string;
  terminalApp: string;
  quitWithAgents: "ask" | "quit";
  confirmClose: boolean;
  interfaceSize: InterfaceSize;
  codeFontSize: string;
  reduceTransparency: boolean;
  motion: MotionPreference;
  homeScene: HomeScene;
  taskGrouping: TaskGrouping;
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
}

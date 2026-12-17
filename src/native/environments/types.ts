export interface EnvironmentStatus {
  engine: {
    installed: boolean;
    running: boolean;
    label: string | null;
    app: string | null;
    version: string | null;
  };
  dns: {
    domain: string;
    owned: boolean;
    registered: boolean;
  };
  blockedPorts: BlockedPort[];
  usage: {
    tasks: number;
    running: number;
  };
  legacyMachine: boolean;
}

export type TaskEnvStatus = "none" | "starting" | "running" | "paused" | "down" | "failed";

export type TaskEnvServiceState =
  | "building"
  | "pulling"
  | "starting"
  | "ready"
  | "failed"
  | "stopped"
  | "exited";

export type TaskEnvServiceKind = "container" | "process";

export interface TaskEnvService {
  name: string;
  kind: TaskEnvServiceKind;
  state: TaskEnvServiceState;
  detail?: string;
  address: string | null;
  url: string | null;
  localhostUrl: string | null;
  localPort: number | null;
  main: boolean;
  ports: number[];
}

export type BlockedReason = "taken" | "denied";

export interface BlockedPort {
  port: number;
  reason: BlockedReason;
  service?: string;
}

export type TaskEnvStepState = "pending" | "running" | "done" | "failed";

export interface TaskEnvStep {
  label: string;
  command: string;
  state: TaskEnvStepState;
}

export type TaskEnvPause = "idle" | "you" | "restart";

export interface TaskEnvDown {
  service: string;
  code: number | null;
  line: string;
}

export interface EnvLogSection {
  services: string[];
  detail: string;
  lines: string[];
}

export interface TaskEnvState {
  sessionId: string;
  projectId: string;
  slug: string;
  status: TaskEnvStatus;
  services: TaskEnvService[];
  steps: TaskEnvStep[];
  lastActiveAt: number;
  idle: boolean;
  startedAt?: number;
  readyMs?: number;
  pausedAt?: number;
  pausedReason?: TaskEnvPause;
  idleMinutes?: number;
  down?: TaskEnvDown;
  blockedPorts?: BlockedPort[];
  error?: string;
}

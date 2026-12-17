import type { TaskEnvStep } from "./types";

const MAX_STEPS = 6;

export interface EnvCommandStep extends TaskEnvStep {
  id: string;
  builds: boolean;
  at: number;
  background?: boolean;
  taskId?: string;
}

interface Block {
  type?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  is_error?: boolean;
  content?: unknown;
  text?: string;
}

const STARTED_ID = /running in background with ID:\s*([\w-]+)/;
const TASK_ID = /<task-id>([^<]+)<\/task-id>/;
const STATUS = /<status>([^<]+)<\/status>/;
const FAILED = new Set(["failed", "error", "killed", "stopped", "cancelled"]);

const resultText = (content: unknown): string =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content.map((block: Block) => block.text ?? "").join("\n")
      : "";

function finishTask(
  steps: readonly EnvCommandStep[],
  taskId: string,
  status: string,
): readonly EnvCommandStep[] {
  if (!steps.some((step) => step.taskId === taskId && step.state === "running")) return steps;
  const state = FAILED.has(status) ? ("failed" as const) : ("done" as const);
  return steps.map((step) =>
    step.taskId === taskId && step.state === "running" ? { ...step, state } : step,
  );
}

export interface EnvAction {
  label: string;
  builds: boolean;
}

const QUOTED = /'[^']*'|"(?:[^"\\]|\\.)*"/g;
const SEPARATOR = /\s*(?:&&|\|\||;|\||\n)\s*/;
const DOCKER_GLOBALS =
  /^docker((?:\s+(?:--context|-c|--host|-H|--config|--log-level)(?:\s+|=)\S+)*)\s+/;
const COMPOSE_OPTION =
  /^(?:-p|-f|--project-name|--file|--profile|--env-file|--project-directory|--ansi|--progress)(?:\s+|=)\S+\s*|^--\S+\s*/;

const MIGRATE = /\bmigrate\b|\bdb:migrate\b|\balembic\s+upgrade\b|\bprisma\s+migrate\b/;
const SEED = /\bseed\b|\bloaddata\b|\bdb:seed\b/;
const INSTALL =
  /\b(?:npm|pnpm|yarn|bun)\s+(?:install|i|ci)\b|\bpip\s+install\b|\bbundle(?:\s+install)?\b|\buv\s+sync\b/;
const DEV_SERVER =
  /^(?:\S*\/)?(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:dev|start|serve)\b|\brails\s+s(?:erver)?\b|\bmanage\.py\s+runserver\b|^(?:npx\s+)?(?:vite|next\s+dev)\b/;

const STARTING = { label: "Starting the services", builds: true };

function insideAction(rest: string): EnvAction | null {
  if (MIGRATE.test(rest)) return { label: "Running migrations", builds: false };
  if (SEED.test(rest)) return { label: "Seeding the database", builds: false };
  if (INSTALL.test(rest)) return { label: "Installing dependencies", builds: false };
  return null;
}

function composeAction(args: string): EnvAction | null {
  let rest = args;
  for (let match = COMPOSE_OPTION.exec(rest); match; match = COMPOSE_OPTION.exec(rest)) {
    rest = rest.slice(match[0].length);
  }
  const [command = "", ...tail] = rest.split(/\s+/);
  const more = tail.join(" ");
  switch (command) {
    case "up":
      return /--build\b/.test(more)
        ? { label: "Building and starting the services", builds: true }
        : STARTING;
    case "build":
      return { label: "Building the images", builds: true };
    case "start":
      return STARTING;
    case "restart":
      return { label: "Restarting the services", builds: false };
    case "stop":
      return { label: "Stopping the services", builds: false };
    case "down":
      return { label: "Removing the services", builds: false };
    case "run":
    case "exec":
      return insideAction(more);
    default:
      return null;
  }
}

const MAKE_TARGETS: Record<string, EnvAction> = {
  up: STARTING,
  start: STARTING,
  dev: STARTING,
  run: STARTING,
  build: { label: "Building the images", builds: true },
  migrate: { label: "Running migrations", builds: false },
  seed: { label: "Seeding the database", builds: false },
};

export function segmentAction(segment: string): EnvAction | null {
  const words = segment.trim().replace(/^(?:\w+=\S*\s+)+/, "");
  const docker = DOCKER_GLOBALS.exec(words);
  if (docker) {
    const rest = words.slice(docker[0].length);
    if (rest.startsWith("compose ")) return composeAction(rest.slice("compose ".length));
    if (/^build\b/.test(rest)) return { label: "Building an image", builds: true };
    if (/^(?:run|start)\b/.test(rest)) return { label: "Starting a container", builds: false };
    if (/^exec\b/.test(rest)) return insideAction(rest);
    return null;
  }
  if (words.startsWith("docker-compose "))
    return composeAction(words.slice("docker-compose ".length));
  const make = /^make\s+([\w-]+)/.exec(words)?.[1];
  if (make) return MAKE_TARGETS[make] ?? null;
  if (DEV_SERVER.test(words)) return { label: "Starting the dev server", builds: false };
  return insideAction(words);
}

export function envActions(command: string): EnvAction[] {
  return command
    .replace(QUOTED, "''")
    .split(SEPARATOR)
    .flatMap((segment) => segmentAction(segment) ?? []);
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function stepLabel(labels: readonly string[]): string {
  const [first = "", second, ...rest] = labels;
  if (!second) return first;
  if (rest.length > 0) return `${first} and ${labels.length - 1} more`;
  return `${first} and ${lowerFirst(second)}`;
}

export const isEnvCommand = (command: string) => envActions(command).length > 0;

function blocksOf(event: Record<string, unknown>): Block[] {
  const content = (event.message as { content?: unknown } | undefined)?.content;
  return Array.isArray(content) ? (content as Block[]) : [];
}

export function applyEnvCommandEvent(
  steps: readonly EnvCommandStep[],
  event: Record<string, unknown>,
  now = Date.now(),
): readonly EnvCommandStep[] {
  if (event.parent_tool_use_id) return steps;
  if (event.type === "system") {
    const taskId = typeof event.task_id === "string" ? event.task_id : "";
    if (event.subtype !== "task_notification" || !taskId) return steps;
    return finishTask(steps, taskId, typeof event.status === "string" ? event.status : "");
  }
  let next = steps;
  for (const block of blocksOf(event)) {
    if (event.type === "assistant" && block.type === "tool_use" && block.name === "Bash") {
      const command = typeof block.input?.command === "string" ? block.input.command : "";
      if (!block.id || next.some((step) => step.id === block.id)) continue;
      const actions = envActions(command);
      if (actions.length === 0) continue;
      const background = block.input?.run_in_background === true;
      const labels = [...new Set(actions.map((action) => action.label))];
      next = [
        ...next,
        {
          id: block.id,
          label: stepLabel(labels),
          command: command.trim().split("\n")[0] ?? "",
          state: "running" as const,
          builds: actions.some((action) => action.builds),
          at: now,
          ...(background ? { background } : {}),
        },
      ].slice(-MAX_STEPS);
    }
    if (event.type === "user" && block.type === "text" && block.text) {
      for (const notice of block.text.split("<task-notification>").slice(1)) {
        const taskId = TASK_ID.exec(notice)?.[1]?.trim();
        if (taskId) next = finishTask(next, taskId, STATUS.exec(notice)?.[1]?.trim() ?? "");
      }
    }
    if (event.type === "user" && block.type === "tool_result" && block.tool_use_id) {
      const id = block.tool_use_id;
      const step = next.find((item) => item.id === id && item.state === "running" && !item.taskId);
      if (!step) continue;
      const data = (event.tool_use_result ?? event.toolUseResult) as
        | { backgroundTaskId?: unknown }
        | undefined;
      const taskId =
        (typeof data?.backgroundTaskId === "string" && data.backgroundTaskId) ||
        STARTED_ID.exec(resultText(block.content))?.[1];
      next = next.map((item) => {
        if (item.id !== id) return item;
        if (item.background && taskId && !block.is_error) return { ...item, taskId };
        return { ...item, state: block.is_error ? "failed" : "done" };
      });
    }
  }
  return next;
}

export const isBuilding = (steps: readonly EnvCommandStep[]) =>
  steps.some((step) => step.builds && step.state === "running");

export const endRunningSteps = (steps: readonly EnvCommandStep[]): readonly EnvCommandStep[] =>
  steps.some((step) => step.state === "running")
    ? steps.map((step) => (step.state === "running" ? { ...step, state: "failed" } : step))
    : steps;

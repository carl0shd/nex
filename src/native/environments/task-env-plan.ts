import { slugName } from "./definition";
import type { TaskEnvStatus } from "./types";

export const MAX_SLUG = 20;
export const DEFAULT_PAUSE_MINUTES = 15;

const RESERVED = /^check-/;

function fit(base: string, suffix: string): string {
  return `${base.slice(0, MAX_SLUG - suffix.length).replace(/-+$/, "")}${suffix}`;
}

export function slugSource(name: string, title: string): string {
  const numbered = /^(?<base>.+)-(?<number>\d+)$/.exec(name)?.groups;
  if (!numbered?.base) return name;
  return slugName(title).endsWith(`-${numbered.number}`) ? name : numbered.base;
}

export function taskSlug(name: string, taken: ReadonlySet<string>): string {
  const cleaned = slugName(name) || "task";
  const base = RESERVED.test(cleaned) ? `t-${cleaned}` : cleaned;
  const first = fit(base, "");
  if (!taken.has(first)) return first;
  for (let index = 2; ; index++) {
    const candidate = fit(base, `-${index}`);
    if (!taken.has(candidate)) return candidate;
  }
}

export function pauseAfterMs(preference: string | undefined): number | null {
  if (preference === undefined) return DEFAULT_PAUSE_MINUTES * 60_000;
  const minutes = Number.parseInt(preference, 10);
  return Number.isFinite(minutes) && minutes > 0 ? minutes * 60_000 : null;
}

export interface IdleCandidate {
  sessionId: string;
  status: TaskEnvStatus;
  lastActiveAt: number;
  viewing: boolean;
  agentRunning: boolean;
}

const pausable = (candidate: IdleCandidate) =>
  (candidate.status === "running" || candidate.status === "down") &&
  !candidate.viewing &&
  !candidate.agentRunning;

export function idleToPause(
  candidates: readonly IdleCandidate[],
  now: number,
  pauseAfter: number | null,
): string[] {
  if (pauseAfter === null) return [];
  return candidates
    .filter((candidate) => pausable(candidate) && now - candidate.lastActiveAt >= pauseAfter)
    .map((candidate) => candidate.sessionId);
}

export const COMPOSE_OVERRIDE = "compose.nex.yaml";

export function agentEnvironmentNote(project: string, folder: string): string {
  return [
    "Nex doesn't start this task's environment: when the work needs the app running (to test it, to see a page, or when the user asks), start it yourself from this worktree, with whatever the project uses, and run its migrations and seed it the way the project does.",
    "",
    "Other worktrees of this project, and its main checkout, may be running their own copy right now. Never stop, reuse or change containers, images or volumes that aren't this task's, and make sure nothing you start clashes with theirs:",
    `- Pass \`-p ${project}\` to every Docker Compose command (up, exec, logs, down…), so this task gets its own containers, network and databases.`,
    `- Put what the compose file fixes in \`${folder}/${COMPOSE_OVERRIDE}\` (git ignores it) and list it after the project's files: \`container_name: !reset null\` for every service, and \`image: !reset null\` for services that are built, so another worktree's build is never overwritten.`,
    '- Host ports: when `docker context show` says `orbstack`, publish none (`ports: !reset []`): each container has its own address and Nex reaches it there. With any other engine, publish a random one instead of a fixed one (`ports: !override ["127.0.0.1::8000"]`).',
    `- Dev servers outside Docker: run them from ${folder} on a free port.`,
    "",
    "Use the Mac's default Docker as it is: never pass `--context`, set `DOCKER_HOST` or use another engine (such as an old Colima machine), because Nex only sees the default one.",
    "",
    "Nex finds what runs from this worktree, shows its state next to this conversation and gives each web service an address (the task's own .nex address for the main one); env_status lists them once the services run. When a frontend calls another service from the browser through a URL that is configured or built in (an API URL in its env), point it at that service's address from env_status, never at localhost or another task's address. Don't stop what you started when you finish: the user looks at it after you.",
  ].join("\n");
}

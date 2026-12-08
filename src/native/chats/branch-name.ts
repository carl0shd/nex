import { cleanWords } from "@native/chats/refine-title-parse";

export interface BranchPlan {
  prefix: string;
  segments: string[];
}

export interface BranchName {
  branch: string;
  name: string;
}

const MAX_LENGTH = 60;
const MAX_SEGMENTS = 2;
const NUMBERED_TRIES = 20;
const MAX_CANDIDATES = 200;

const trimDashes = (text: string) => text.replace(/^-+|-+$/g, "");
const cleanPrefix = (prefix: string) => prefix.replace(/^\/+|\/+$/g, "");

function fitLength(segments: string[]): string[] {
  const fitted = [...segments];
  while (fitted.join("/").length > MAX_LENGTH) {
    const last = fitted.length - 1;
    const room = MAX_LENGTH - fitted.slice(0, last).join("/").length - (last > 0 ? 1 : 0);
    if (room < 1) {
      fitted.pop();
      continue;
    }
    fitted[last] = trimDashes(fitted[last].slice(0, room));
    if (!fitted[last]) fitted.pop();
  }
  return fitted;
}

export function branchPlan(input: string, prefix: string): BranchPlan | null {
  const own = cleanPrefix(prefix);
  let segments = input
    .split("/")
    .map((segment) => cleanWords(segment).join("-"))
    .filter(Boolean);
  const prefixSegments = own ? own.split("/").map((segment) => cleanWords(segment).join("-")) : [];
  if (
    prefixSegments.length > 0 &&
    segments.length > prefixSegments.length &&
    prefixSegments.every((segment, index) => segments[index] === segment)
  ) {
    segments = segments.slice(prefixSegments.length);
  }
  if (segments.length > MAX_SEGMENTS) {
    segments = [segments[0], segments.slice(1).join("-")];
  }
  segments = fitLength(segments);
  return segments.length > 0 ? { prefix: own, segments } : null;
}

export function branchName(plan: BranchPlan): BranchName {
  const own = plan.segments.join("/");
  return {
    branch: plan.prefix ? `${plan.prefix}/${own}` : own,
    name: plan.segments.join("-"),
  };
}

function numbered(plan: BranchPlan, number: number): BranchPlan {
  if (number === 1) return plan;
  const suffix = `-${number}`;
  const last = plan.segments.length - 1;
  const head = plan.segments.slice(0, last);
  const room = MAX_LENGTH - (head.length > 0 ? head.join("/").length + 1 : 0) - suffix.length;
  const base = trimDashes(plan.segments[last].slice(0, Math.max(1, room)));
  return { ...plan, segments: [...head, `${base}${suffix}`] };
}

export const flatPlan = (plan: BranchPlan): BranchPlan => ({
  ...plan,
  segments: [plan.segments.join("-")],
});

export function* branchCandidates(plan: BranchPlan): Generator<BranchName> {
  const seen = new Set<string>();
  const flat = flatPlan(plan);
  const plans = [
    ...Array.from({ length: NUMBERED_TRIES }, (_, index) => numbered(plan, index + 1)),
    ...Array.from({ length: MAX_CANDIDATES }, (_, index) => numbered(flat, index + 1)),
  ];
  for (const candidate of plans) {
    const name = branchName(candidate);
    if (seen.has(name.branch)) continue;
    seen.add(name.branch);
    yield name;
  }
}

export function refClash(branch: string, refs: ReadonlySet<string>): boolean {
  if (refs.has(branch)) return true;
  const parts = branch.split("/");
  for (let end = 1; end < parts.length; end++) {
    if (refs.has(parts.slice(0, end).join("/"))) return true;
  }
  const below = `${branch}/`;
  for (const ref of refs) if (ref.startsWith(below)) return true;
  return false;
}

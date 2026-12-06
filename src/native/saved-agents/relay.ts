export const MAX_CHAIN_DEPTH = 3;
export const MAX_RUNNING_CHILDREN = 3;

const ANSWER_MAX = 6000;

function clamp(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function finishedMessage(agentName: string, turn: { answer: string; isError: boolean }) {
  const answer = clamp(turn.answer.trim(), ANSWER_MAX);
  if (turn.isError) {
    return answer
      ? `${agentName} stopped with an error: ${answer}`
      : `${agentName} stopped with an error.`;
  }
  return answer ? `${agentName} finished: ${answer}` : `${agentName} finished without an answer.`;
}

export function joinMessages(messages: readonly string[]): string {
  return messages.join("\n\n---\n\n");
}

export function chainDepth(id: string, parentOf: (id: string) => string | null): number {
  const seen = new Set<string>();
  let depth = 0;
  let current: string | null = id;
  while (current && !seen.has(current)) {
    seen.add(current);
    depth += 1;
    current = parentOf(current);
  }
  return depth;
}

export function firstLine(value: string, max = 80): string {
  const line = value.trim().split("\n")[0]?.trim() ?? "";
  return clamp(line, max);
}

export function sqliteTimeMs(value: string): number {
  return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
}

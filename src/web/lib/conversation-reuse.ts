import type { ConversationItem, ToolCall, ToolResult, Todo } from "@/lib/transcript";

function sameList<T>(
  a: readonly T[] | undefined,
  b: readonly T[] | undefined,
  same: (x: T, y: T) => boolean,
) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((value, index) => same(value, b[index]));
}

const identical = <T>(a: T, b: T) => a === b;

function sameResult(a: ToolResult | undefined, b: ToolResult | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.isError === b.isError &&
    a.data === b.data &&
    a.text === b.text &&
    sameList(a.images, b.images, identical)
  );
}

export function sameCall(a: ToolCall, b: ToolCall): boolean {
  return (
    a === b ||
    (a.id === b.id &&
      a.name === b.name &&
      a.input === b.input &&
      a.startedAt === b.startedAt &&
      a.endedAt === b.endedAt &&
      a.backgroundStatus === b.backgroundStatus &&
      sameResult(a.result, b.result))
  );
}

const sameTodo = (a: Todo, b: Todo) => a.label === b.label && a.status === b.status;

export function sameItem(a: ConversationItem, b: ConversationItem): boolean {
  if (a === b) return true;
  if (a.id !== b.id || a.kind !== b.kind) return false;
  switch (a.kind) {
    case "user": {
      const other = b as typeof a;
      return (
        a.text === other.text && a.at === other.at && sameList(a.images, other.images, identical)
      );
    }
    case "text": {
      const other = b as typeof a;
      return a.text === other.text && a.at === other.at;
    }
    case "tool":
      return sameCall(a.call, (b as typeof a).call);
    case "reads":
    case "agents":
      return sameList(a.calls, (b as typeof a).calls, sameCall);
    case "todos":
      return sameList(a.todos, (b as typeof a).todos, sameTodo);
    case "command": {
      const other = b as typeof a;
      return a.name === other.name && a.output === other.output;
    }
    case "divider":
      return a.label === (b as typeof a).label;
    case "moved": {
      const other = b as typeof a;
      return a.branch === other.branch && a.base === other.base;
    }
    case "compacted": {
      const other = b as typeof a;
      return a.before === other.before && a.after === other.after && a.summary === other.summary;
    }
    case "thought": {
      const other = b as typeof a;
      return a.text === other.text && a.seconds === other.seconds;
    }
    case "limit":
      return a.text === (b as typeof a).text;
    case "signedOut":
      return true;
  }
}

export function reuseItems(
  previous: readonly ConversationItem[],
  next: readonly ConversationItem[],
): readonly ConversationItem[] {
  if (previous.length === 0) return next;
  const byId = new Map(previous.map((item) => [item.id, item]));
  const merged = next.map((item) => {
    const before = byId.get(item.id);
    return before && sameItem(before, item) ? before : item;
  });
  const unchanged =
    merged.length === previous.length && merged.every((item, index) => item === previous[index]);
  return unchanged ? previous : merged;
}

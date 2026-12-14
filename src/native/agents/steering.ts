type Line = Record<string, unknown>;

export interface Steer {
  id: string;
  results: number;
}

export const steer = (id: string): Steer => ({ id, results: 0 });

export const isReplay = (line: Line): boolean =>
  line.type === "user" && line.isReplay === true && !line.parent_tool_use_id;

export function takeSteer(pending: Steer[], line: Line): boolean {
  if (!isReplay(line)) return false;
  const index = pending.findIndex((item) => item.id === line.uuid);
  if (index < 0) return false;
  pending.splice(index, 1);
  return true;
}

export function turnContinues(pending: Steer[]): boolean {
  const waiting = pending.filter((item) => item.results === 0);
  pending.splice(0, pending.length, ...waiting.map((item) => ({ ...item, results: 1 })));
  return waiting.length > 0;
}

export function queuedCommandAsUser(entry: Line): Line | null {
  const attachment = entry.attachment as Line | undefined;
  if (entry.type !== "attachment" || attachment?.type !== "queued_command") return null;
  if (attachment.commandMode !== "prompt" || typeof attachment.source_uuid !== "string") {
    return null;
  }
  return {
    type: "user",
    uuid: attachment.source_uuid,
    parentUuid: entry.parentUuid ?? null,
    isSidechain: entry.isSidechain ?? false,
    timestamp: attachment.timestamp ?? entry.timestamp,
    message: { role: "user", content: attachment.prompt },
  };
}

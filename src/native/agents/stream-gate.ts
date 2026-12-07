export type StreamLine = Record<string, unknown>;

export const STREAM_FLUSH_MS = 33;

interface StreamPayload {
  type?: string;
  index?: number;
  content_block?: { type?: string };
  delta?: { type?: string } & Record<string, unknown>;
  usage?: { output_tokens?: unknown };
}

type MergedField = "text" | "partial_json" | "thinking";

const MERGED_FIELD: Record<string, MergedField> = {
  text_delta: "text",
  input_json_delta: "partial_json",
  thinking_delta: "thinking",
};

const BLOCK_KIND: Record<string, string> = {
  text: "text",
  thinking: "thinking",
  redacted_thinking: "thinking",
  tool_use: "tool",
};

interface MergedDelta {
  line: StreamLine;
  field: MergedField;
  text: string;
}

interface PendingDelta extends MergedDelta {
  index: number;
  deltaType: string;
}

interface TrackedBlock {
  base: StreamLine;
  start: StreamLine | null;
  kind: string | undefined;
  deltas: Map<string, MergedDelta>;
  closed: boolean;
}

const payloadOf = (line: StreamLine) => (line.event ?? {}) as StreamPayload;

function mergedLine({ line, field, text }: MergedDelta): StreamLine {
  const event = payloadOf(line);
  return { ...line, event: { ...event, delta: { ...event.delta, [field]: text } } };
}

function mergeable(event: StreamPayload): MergedDelta["field"] | null {
  const field = MERGED_FIELD[event.delta?.type ?? ""];
  return field && typeof event.delta?.[field] === "string" ? field : null;
}

export class StreamGate {
  private live: boolean;
  private pending: PendingDelta | null = null;
  private message: StreamLine | null = null;
  private thinking: StreamLine | null = null;
  private usage: StreamLine | null = null;
  private blocks = new Map<number, TrackedBlock>();
  private withheld = false;

  constructor(live: boolean) {
    this.live = live;
  }

  get hasPending(): boolean {
    return this.pending !== null;
  }

  push(line: StreamLine): StreamLine[] {
    if (line.type !== "stream_event") {
      const out = this.flush();
      this.track(line);
      out.push(line);
      return out;
    }
    if (line.parent_tool_use_id) return [];
    const event = payloadOf(line);
    this.trackStream(line, event);
    if (!event.type?.startsWith("content_block_")) return [...this.flush(), line];
    if (!this.live) {
      this.withheld = true;
      return [];
    }
    return this.coalesce(line, event);
  }

  flush(): StreamLine[] {
    const pending = this.pending;
    if (!pending) return [];
    this.pending = null;
    return [mergedLine(pending)];
  }

  setLive(live: boolean): StreamLine[] {
    if (live === this.live) return [];
    this.live = live;
    return live ? this.replay() : this.flush();
  }

  reset(): void {
    this.pending = null;
    this.closeMessage();
  }

  private coalesce(line: StreamLine, event: StreamPayload): StreamLine[] {
    const field = event.type === "content_block_delta" ? mergeable(event) : null;
    if (!field) return [...this.flush(), line];
    const index = event.index ?? 0;
    const deltaType = event.delta?.type ?? "";
    const text = event.delta?.[field] as string;
    const pending = this.pending;
    if (pending && pending.index === index && pending.deltaType === deltaType) {
      pending.text += text;
      return [];
    }
    const out = this.flush();
    this.pending = { line, field, text, index, deltaType };
    return out;
  }

  private replay(): StreamLine[] {
    if (!this.message || !this.withheld) return [];
    this.withheld = false;
    const out = [this.message];
    for (const [index, block] of this.blocks) {
      if (block.start) out.push(block.start);
      for (const delta of block.deltas.values()) out.push(mergedLine(delta));
      if (block.closed) out.push({ ...block.base, event: { type: "content_block_stop", index } });
    }
    if (this.thinking) out.push(this.thinking);
    if (this.usage) out.push(this.usage);
    return out;
  }

  private closeMessage() {
    this.message = null;
    this.thinking = null;
    this.usage = null;
    this.blocks.clear();
    this.withheld = false;
  }

  private track(line: StreamLine) {
    if (line.parent_tool_use_id) return;
    if (line.type === "result") this.closeMessage();
    else if (line.type === "system" && line.subtype === "thinking_tokens" && this.message) {
      this.thinking = line;
    } else if (line.type === "assistant") {
      const content = (line.message as { content?: { type?: string }[] } | undefined)?.content;
      const finished = new Set(content?.map((block) => BLOCK_KIND[block.type ?? ""]));
      for (const block of this.blocks.values()) {
        if (block.kind && finished.has(block.kind)) block.closed = true;
      }
    }
  }

  private trackStream(line: StreamLine, event: StreamPayload) {
    const index = event.index ?? 0;
    switch (event.type) {
      case "message_start":
        this.closeMessage();
        this.message = line;
        return;
      case "message_stop":
        this.closeMessage();
        return;
      case "message_delta":
        if (typeof event.usage?.output_tokens === "number") this.usage = line;
        return;
      case "content_block_start":
        this.blocks.delete(index);
        this.blocks.set(index, {
          base: line,
          start: line,
          kind: BLOCK_KIND[event.content_block?.type ?? ""],
          deltas: new Map(),
          closed: false,
        });
        return;
      case "content_block_delta": {
        const field = mergeable(event);
        if (!field) return;
        let block = this.blocks.get(index);
        if (!block) {
          block = { base: line, start: null, kind: undefined, deltas: new Map(), closed: false };
          this.blocks.set(index, block);
        }
        const deltaType = event.delta?.type ?? "";
        const text = event.delta?.[field] as string;
        const merged = block.deltas.get(deltaType);
        if (merged) merged.text += text;
        else block.deltas.set(deltaType, { line, field, text });
        return;
      }
      case "content_block_stop": {
        const block = this.blocks.get(index);
        if (block) block.closed = true;
        return;
      }
    }
  }
}

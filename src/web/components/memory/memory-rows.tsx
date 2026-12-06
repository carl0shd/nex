import { useState } from "react";
import { Brain } from "lucide-react";
import type { MemoryHit, MemoryRef } from "@native/memory/types";
import { Expand } from "@/components/atoms/expand";
import { ValuePill } from "@/components/atoms/value-pill";
import GlideMenu from "@/components/primitives/glide-menu";
import { BlockRow } from "@/components/task/blocks";
import { memoryKey, savedLabel, usedLabel } from "@/lib/memory-journal";

export function MemoryHitList({
  hits,
  onOpen,
}: {
  hits: readonly MemoryHit[];
  onOpen: (ref: MemoryRef) => void;
}) {
  return (
    <GlideMenu className="mb-1 ml-1.5 flex flex-col border-l border-line pl-[9px]">
      {hits.map((hit) => (
        <button
          key={memoryKey(hit)}
          type="button"
          data-menu-row
          onClick={() => onOpen(hit)}
          className="interactive press-wide relative flex h-7 w-full min-w-0 cursor-pointer items-center gap-3 rounded-control px-2 text-left select-none"
        >
          <span className="min-w-0 flex-1 truncate text-sm text-ink-2" title={hit.title}>
            {hit.title}
          </span>
          <ValuePill className="max-w-[160px] rounded-[6px]">
            <span className="truncate" title={hit.source.label}>
              {hit.source.label}
            </span>
          </ValuePill>
        </button>
      ))}
    </GlideMenu>
  );
}

export function MemoryUsedRow({
  hits,
  onOpen,
}: {
  hits: readonly MemoryHit[];
  onOpen: (ref: MemoryRef) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col">
      <BlockRow
        icon={Brain}
        verb={usedLabel(hits.length)}
        chevron={open ? "down" : "right"}
        onToggle={() => setOpen(!open)}
      />
      <Expand open={open}>
        <MemoryHitList hits={hits} onOpen={onOpen} />
      </Expand>
    </div>
  );
}

export function MemorySavedRow({
  hit,
  onOpen,
}: {
  hit: MemoryHit;
  onOpen: (ref: MemoryRef) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(hit)}
      className="group interactive press-wide -mx-2 flex h-[30px] min-w-0 cursor-pointer items-center gap-[9px] rounded-control px-2 text-left select-none hover:bg-hover"
    >
      <span className="flex w-3.5 shrink-0 justify-center text-accent-ink">
        <Brain width={13} height={13} strokeWidth={2} />
      </span>
      <span className="max-w-[60%] shrink-0 truncate text-sm font-medium text-ink">
        {savedLabel(hit)}
      </span>
      <span className="shrink-0 text-sm text-ink-5">·</span>
      <span className="min-w-0 flex-1 truncate text-sm text-ink-3" title={hit.title}>
        {hit.title}
      </span>
      <span className="ml-2 shrink-0 text-xs font-medium text-ink-3 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
        Open
      </span>
    </button>
  );
}

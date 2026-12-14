import { compactTokens, formatUsd, type SpendPart } from "@/lib/usage";
import { cn } from "@/lib/utils";

const SWATCH: Record<SpendPart["id"], string> = {
  reread: "bg-accent",
  cached: "bg-blue",
  replies: "bg-violet",
  input: "bg-ink-4",
};

function SpendPartRow({ part }: { part: SpendPart }) {
  return (
    <div className="flex min-w-0 items-center gap-1.5 text-2xs tabular-nums">
      <span className={cn("size-1.5 shrink-0 rounded-full", SWATCH[part.id])} />
      <span className="truncate text-ink-3">{part.label}</span>
      <span className="ml-auto shrink-0 text-ink-2">{formatUsd(part.costUsd)}</span>
      <span className="w-9 shrink-0 text-right text-ink-4">{compactTokens(part.tokens)}</span>
    </div>
  );
}

export function SpendBreakdown({ parts }: { parts: readonly SpendPart[] }) {
  const total = parts.reduce((sum, part) => sum + part.costUsd, 0);
  if (total <= 0) return null;
  return (
    <div aria-label="Where today's spend went" className="mt-3 px-2.5">
      <div className="flex h-1.5 gap-px overflow-hidden rounded-full bg-hover">
        {parts
          .filter((part) => part.costUsd > 0)
          .map((part) => (
            <span
              key={part.id}
              className={cn("bar-grow h-full", SWATCH[part.id])}
              style={{ width: `${(part.costUsd / total) * 100}%` }}
            />
          ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1">
        {parts.map((part) => (
          <SpendPartRow key={part.id} part={part} />
        ))}
      </div>
    </div>
  );
}

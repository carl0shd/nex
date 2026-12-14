import { usageTone, type UsageTone, type WeeklyLimit } from "@/lib/usage";
import { cn } from "@/lib/utils";

const FILL: Record<UsageTone, string> = {
  green: "bg-green",
  orange: "bg-orange",
  red: "bg-red",
};

function WeeklyLimitRow({ limit }: { limit: WeeklyLimit }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2">
        <span className="truncate text-xs text-ink-2">{limit.label}</span>
        <span className="shrink-0 text-2xs text-ink-4 tabular-nums">{limit.resets}</span>
        <span className="ml-auto shrink-0 text-xs font-medium text-ink tabular-nums">
          {limit.percent}%
        </span>
      </div>
      <div className="relative h-1 rounded-full bg-hover">
        <span
          className={cn(
            "bar-grow absolute inset-y-0 left-0 rounded-full",
            FILL[usageTone(limit.percent)],
          )}
          style={{ width: `${Math.min(100, limit.percent)}%` }}
        />
      </div>
    </div>
  );
}

export function WeeklyLimits({ limits }: { limits: readonly WeeklyLimit[] }) {
  if (limits.length === 0) return null;
  return (
    <section
      aria-label="Weekly limits"
      className="mx-2 flex flex-col gap-3 border-t border-line px-2.5 pt-3 pb-3.5"
    >
      {limits.map((limit) => (
        <WeeklyLimitRow key={limit.id} limit={limit} />
      ))}
    </section>
  );
}

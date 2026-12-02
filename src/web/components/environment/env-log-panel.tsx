import { useLayoutEffect, useRef } from "react";
import { Copy, SquareTerminal } from "lucide-react";
import type { EnvLogSection } from "@native/environments/types";
import { Button } from "@/components/atoms/button";
import { Spinner } from "@/components/atoms/spinner";
import { cn } from "@/lib/utils";

const ERROR_LINE = /error|fatal|failed|exception|traceback|denied|not found/i;

function LogSection({ section }: { section: EnvLogSection }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [section.lines]);
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="flex min-w-0 items-center gap-1.5 text-2xs">
        {section.services.length > 0 && (
          <span className="shrink-0 font-medium text-ink-2">{section.services.join(", ")}</span>
        )}
        <span title={section.detail} className="truncate text-ink-4">
          {section.detail}
        </span>
      </span>
      {section.lines.length > 0 && (
        <div
          ref={ref}
          className="quiet-scroll max-h-[260px] overflow-y-auto rounded-control bg-inset px-3 py-2 font-mono text-2xs leading-[17px] shadow-[inset_0_0_0_1px_var(--line)] select-text"
        >
          {section.lines.map((line, index) => (
            <span
              key={index}
              className={cn(
                "block [overflow-wrap:anywhere] whitespace-pre-wrap",
                ERROR_LINE.test(line) ? "text-red" : "text-ink-3",
              )}
            >
              {line || " "}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function EnvLogPanel({
  sections,
  onCopy,
  onOpenShell,
}: {
  sections: readonly EnvLogSection[] | null;
  onCopy?: () => void;
  onOpenShell?: () => void;
}) {
  const empty = sections !== null && sections.every((section) => section.lines.length === 0);
  return (
    <div className="flex flex-col gap-2.5 border-b border-line bg-red-tint/15 px-4 py-3">
      {sections === null && (
        <span className="flex items-center gap-2 text-2xs text-ink-4">
          <Spinner />
          Reading the log
        </span>
      )}
      {sections?.map((section, index) => (
        <LogSection key={`${section.services.join(",")}-${index}`} section={section} />
      ))}
      {empty && (
        <span className="text-2xs text-ink-4">
          Nex has no output saved for this start. Try again to get a fresh log.
        </span>
      )}
      {sections !== null && (!empty || onOpenShell) && (
        <div className="flex items-center gap-1.5">
          {!empty && (
            <Button variant="quiet" size="xs" onClick={onCopy}>
              <Copy size={12} />
              Copy log
            </Button>
          )}
          {onOpenShell && (
            <Button variant="quiet" size="xs" onClick={onOpenShell}>
              <SquareTerminal size={12} />
              Follow in Shell
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

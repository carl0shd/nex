import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { Switch } from "@/components/atoms/switch";
import { cn } from "@/lib/utils";

export interface FieldPillContent {
  icon?: ReactNode;
  label: string;
  trailing?: ReactNode;
  shrink?: boolean;
}

const LONG_LABEL_PX = 180;

function PillContent({
  icon,
  label,
  trailing,
  truncate,
}: Pick<FieldPillContent, "icon" | "label" | "trailing"> & { truncate: boolean }) {
  return (
    <>
      {icon && <span className="flex shrink-0">{icon}</span>}
      <span
        className={cn("min-w-0 overflow-hidden", truncate && "truncate")}
        style={{ maxWidth: LONG_LABEL_PX }}
      >
        {label}
      </span>
      {trailing && <span className="flex shrink-0 items-center gap-[5px]">{trailing}</span>}
    </>
  );
}

function AnimatedContent({ shrink, ...content }: FieldPillContent & { shrink: boolean }) {
  const naturalRef = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number>();
  const [resizing, setResizing] = useState(false);
  useLayoutEffect(() => {
    const natural = naturalRef.current;
    if (!natural) return;
    // offsetWidth ignores the dialog's entrance scale; +1 covers its rounding of fractional text.
    const measure = () => {
      const next = natural.offsetWidth + 1;
      setWidth((current) => {
        if (current !== undefined && current !== next) setResizing(true);
        return next;
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(natural);
    return () => observer.disconnect();
  }, []);
  return (
    <span
      onTransitionEnd={() => setResizing(false)}
      className={cn(
        "relative flex items-center gap-[7px] overflow-hidden transition-[width] duration-200 ease-out-strong",
        shrink ? "min-w-0 shrink" : "shrink-0",
      )}
      style={{ width }}
    >
      <span
        ref={naturalRef}
        aria-hidden
        className="invisible absolute top-0 left-0 flex w-max items-center gap-[7px]"
      >
        <PillContent {...content} truncate />
      </span>
      <PillContent {...content} truncate={!resizing} />
    </span>
  );
}

export function FieldPill({
  icon,
  label,
  trailing,
  open = false,
  shrink = false,
  animate = true,
  disabled = false,
  onClick,
}: FieldPillContent & {
  open?: boolean;
  disabled?: boolean;
  animate?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      aria-expanded={open}
      disabled={disabled}
      title={shrink ? label : undefined}
      onClick={onClick}
      className={cn(
        "interactive press flex h-7 cursor-pointer items-center gap-[7px] rounded-full pr-[9px] text-xs font-medium whitespace-nowrap select-none",
        icon ? "pl-[7px]" : "pl-3",
        shrink ? "max-w-[260px] min-w-0 shrink" : "shrink-0",
        open
          ? "bg-hover-2 text-ink shadow-[inset_0_0_0_1px_var(--line-focus)]"
          : "bg-field text-ink-2 hover:bg-hover hover:text-ink",
        "disabled:pointer-events-none disabled:opacity-50",
      )}
    >
      {animate ? (
        <AnimatedContent icon={icon} label={label} trailing={trailing} shrink={shrink} />
      ) : (
        <PillContent icon={icon} label={label} trailing={trailing} truncate />
      )}
      <ChevronDown width={10} height={10} strokeWidth={2.5} className="shrink-0 text-ink-4" />
    </button>
  );
}

export function FieldAction({
  icon,
  label,
  disabled = false,
  onClick,
}: {
  icon?: ReactNode;
  label: string;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="interactive press flex h-7 shrink-0 cursor-pointer items-center gap-[7px] rounded-full bg-field pr-3 pl-[7px] text-xs font-medium whitespace-nowrap text-ink-2 select-none hover:bg-hover hover:text-ink disabled:pointer-events-none disabled:opacity-50"
    >
      {icon && <span className="flex shrink-0">{icon}</span>}
      {label}
    </button>
  );
}

export function FieldToggle({
  icon,
  label,
  checked,
  disabled = false,
  onChange,
}: {
  icon?: ReactNode;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange?.(!checked)}
      className={cn(
        "interactive press flex h-7 shrink-0 cursor-pointer items-center gap-[7px] rounded-full bg-field pr-1.5 pl-[7px] text-xs font-medium whitespace-nowrap select-none hover:bg-hover",
        checked ? "text-ink-2 hover:text-ink" : "text-ink-4 hover:text-ink-3",
        "disabled:pointer-events-none disabled:opacity-50",
      )}
    >
      {icon && <span className="flex shrink-0">{icon}</span>}
      {label}
      <Switch checked={checked} size="sm" display />
    </button>
  );
}

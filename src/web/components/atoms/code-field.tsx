import { useId, useState } from "react";
import { cn } from "@/lib/utils";

export function CodeField({
  length = 6,
  value,
  onChange,
  onComplete,
  invalid = false,
  disabled = false,
  label,
  className,
}: {
  length?: number;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  invalid?: boolean;
  disabled?: boolean;
  label: string;
  className?: string;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const current = Math.min(value.length, length - 1);

  const change = (raw: string) => {
    const digits = raw.replace(/\D/g, "").slice(0, length);
    onChange(digits);
    if (digits.length === length && digits !== value) onComplete?.(digits);
  };

  return (
    <div className={cn("relative flex gap-2", className)}>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      {Array.from({ length }, (_, index) => (
        <span
          key={index}
          aria-hidden
          className={cn(
            "flex h-[54px] w-11 items-center justify-center rounded-panel bg-elevated text-2xl font-semibold text-ink tabular-nums shadow-[inset_0_0_0_1px_var(--line-strong)] transition-shadow duration-150 ease-out",
            focused && index === current && !disabled && "shadow-[inset_0_0_0_1.5px_var(--accent)]",
            invalid && "shadow-[inset_0_0_0_1.5px_var(--red)]",
          )}
        >
          {value[index] ?? ""}
        </span>
      ))}
      <input
        id={id}
        value={value}
        disabled={disabled}
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="one-time-code"
        enterKeyHint="go"
        maxLength={length}
        aria-invalid={invalid || undefined}
        onChange={(event) => change(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-lg text-transparent caret-transparent outline-none select-text"
      />
    </div>
  );
}

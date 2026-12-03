import { InlineRename } from "@/components/atoms/inline-rename";
import { cn } from "@/lib/utils";

export function EditableText({
  value,
  label,
  editing,
  onEditingChange,
  onSave,
  className,
}: {
  value: string;
  label: string;
  editing: boolean;
  onEditingChange: (editing: boolean) => void;
  onSave: (value: string) => void;
  className?: string;
}) {
  if (editing)
    return (
      <InlineRename
        label={label}
        name={value}
        className={className}
        onDone={(next) => {
          onEditingChange(false);
          if (next) onSave(next);
        }}
      />
    );

  return (
    <button
      type="button"
      aria-label={`${label}: ${value}`}
      title={value}
      onClick={() => onEditingChange(true)}
      className={cn(
        "flex h-6 max-w-full min-w-0 cursor-text items-center self-start rounded-chip px-1.5 text-left text-sm font-semibold text-ink select-none interactive hover:bg-hover",
        className,
      )}
    >
      <span className="truncate">{value}</span>
    </button>
  );
}

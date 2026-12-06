import { useState, type ReactNode, type TextareaHTMLAttributes } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { Checkbox } from "@/components/atoms/checkbox";
import { IconButton } from "@/components/atoms/icon-button";
import { Switch } from "@/components/atoms/switch";
import { TextField } from "@/components/atoms/text-field";
import { SelectMenu, type SelectOption } from "@/components/primitives/select-menu";
import { cn } from "@/lib/utils";

export function AgentFormRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid min-h-[30px] grid-cols-[112px_minmax(0,1fr)] items-center gap-2.5">
      <span className="truncate text-sm text-ink">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function AgentSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly SelectOption<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <AgentFormRow label={label}>
      <SelectMenu value={value} options={options} onChange={onChange} className="w-full min-w-0" />
    </AgentFormRow>
  );
}

export function AgentSwitchRow({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex min-h-[30px] items-center gap-3">
      <span className="min-w-0 flex-1 truncate text-sm text-ink">{label}</span>
      <Switch size="sm" label={label} checked={checked} onChange={onChange} />
    </div>
  );
}

export function AgentTextArea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "field-sizing-content min-h-[112px] w-full resize-none rounded-field bg-field px-3 py-2.5 text-sm leading-5 text-ink shadow-inset-field outline-none transition-shadow duration-150 select-text placeholder:text-ink-4 focus:shadow-focus",
        className,
      )}
      {...props}
    />
  );
}

export function AgentField({ className, ...props }: React.ComponentProps<typeof TextField>) {
  return (
    <TextField size="md" className={cn("h-[30px] rounded-control text-sm", className)} {...props} />
  );
}

export function NameChecklist({
  names,
  checked,
  onChange,
  addLabel,
}: {
  names: readonly string[];
  checked: readonly string[];
  onChange: (checked: string[]) => void;
  addLabel: string;
}) {
  const [draft, setDraft] = useState("");
  const shown = [...new Set([...names, ...checked])];
  const toggle = (name: string, on: boolean) =>
    onChange(on ? [...checked, name] : checked.filter((item) => item !== name));
  const add = () => {
    const name = draft.trim();
    if (!name) return;
    if (!checked.includes(name)) onChange([...checked, name]);
    setDraft("");
  };
  return (
    <div className="flex flex-col gap-1.5">
      {shown.map((name) => {
        const on = checked.includes(name);
        return (
          <button
            key={name}
            type="button"
            role="checkbox"
            aria-checked={on}
            onClick={() => toggle(name, !on)}
            className="interactive press-wide flex min-h-7 cursor-pointer items-center gap-2.5 rounded-control text-left text-sm text-ink select-none"
          >
            <Checkbox display checked={on} />
            <span title={name} className="min-w-0 truncate">
              {name}
            </span>
          </button>
        );
      })}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <AgentField
            aria-label={addLabel}
            placeholder={addLabel}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              add();
            }}
          />
        </div>
        <IconButton aria-label="Add" size="sm" onClick={add} disabled={!draft.trim()}>
          <Plus width={13} height={13} strokeWidth={2.25} />
        </IconButton>
      </div>
    </div>
  );
}

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <IconButton aria-label={label} size="sm" onClick={onClick} className="size-6">
      <X width={12} height={12} strokeWidth={2.25} />
    </IconButton>
  );
}

export function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="quiet" size="xs" onClick={onClick}>
      <Plus width={11} height={11} strokeWidth={2.5} />
      {label}
    </Button>
  );
}

import { useState, type FormEvent } from "react";
import { ArrowUp, Plus } from "lucide-react";
import { IconButton } from "@/components/atoms/icon-button";
import { Spinner } from "@/components/atoms/spinner";
import { cn } from "@/lib/utils";

export function AskField({
  placeholder,
  busy = false,
  disabled = false,
  onSend,
  onAdd,
  className,
}: {
  placeholder: string;
  busy?: boolean;
  disabled?: boolean;
  onSend: (text: string) => Promise<boolean> | boolean | void;
  onAdd?: () => void;
  className?: string;
}) {
  const [text, setText] = useState("");
  const ready = text.trim().length > 0 && !busy && !disabled;
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    const sent = await onSend(text.trim());
    if (sent !== false) setText("");
  };
  return (
    <form
      onSubmit={(event) => void submit(event)}
      className={cn(
        "flex h-[52px] items-center gap-2 rounded-full bg-surface-raised pr-1.5 shadow-[0_0_0_1px_var(--line-strong)]",
        onAdd ? "pl-1.5" : "pl-5",
        className,
      )}
    >
      {onAdd && (
        <IconButton aria-label="New" onClick={onAdd} disabled={disabled} className="size-10">
          <Plus width={20} height={20} strokeWidth={2} />
        </IconButton>
      )}
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        enterKeyHint="send"
        disabled={disabled}
        className="min-w-0 flex-1 bg-transparent text-ink outline-none select-text placeholder:text-ink-4"
      />
      <button
        type="submit"
        aria-label="Send"
        disabled={!ready}
        className="interactive press flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-accent text-on-accent select-none disabled:pointer-events-none disabled:opacity-40"
      >
        {busy ? (
          <Spinner className="size-4 border-t-on-accent" />
        ) : (
          <ArrowUp width={18} height={18} strokeWidth={2.5} />
        )}
      </button>
    </form>
  );
}

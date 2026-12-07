import { ClaudeTile } from "@/components/atoms/agent-tile";
import { CardButton } from "@/components/task/block-cards";
import { cn } from "@/lib/utils";

export type CardSize = "default" | "touch";

export function PermissionCard({
  title,
  subject,
  alwaysLabel = "Always allow",
  canRemember = true,
  answering = false,
  size = "default",
  onAllow,
  onAlwaysAllow,
  onDeny,
}: {
  title: string;
  subject: string;
  alwaysLabel?: string;
  canRemember?: boolean;
  answering?: boolean;
  size?: CardSize;
  onAllow?: () => void;
  onAlwaysAllow?: () => void;
  onDeny?: () => void;
}) {
  const touch = size === "touch";
  const buttonSize = touch ? "touch" : "md";
  return (
    <div className="flex flex-col gap-2.5 rounded-menu bg-surface-raised px-3.5 py-3 shadow-[0_0_0_1px_var(--ring-waiting)]">
      <span
        className={cn(
          "flex items-center gap-2 font-medium text-orange",
          touch ? "text-base" : "text-xs",
        )}
      >
        <ClaudeTile size={18} />
        {title}
      </span>
      <div
        className={cn(
          "rounded-control bg-inset px-3 py-[7px] font-mono text-xs text-ink select-text",
          touch ? "max-h-28 overflow-y-auto break-all whitespace-pre-wrap" : "truncate",
        )}
      >
        {subject}
      </div>
      <div className={cn("flex min-w-0 items-center", touch ? "gap-2 *:flex-1" : "gap-1.5")}>
        <CardButton kind="primary" size={buttonSize} disabled={answering} onClick={onAllow}>
          {touch ? "Allow" : "Allow once"}
        </CardButton>
        {canRemember && (
          <CardButton
            size={buttonSize}
            disabled={answering}
            title={alwaysLabel}
            className="min-w-0 shrink"
            onClick={onAlwaysAllow}
          >
            <span className="truncate">{touch ? "Always" : alwaysLabel}</span>
          </CardButton>
        )}
        <CardButton kind="danger" size={buttonSize} disabled={answering} onClick={onDeny}>
          Deny
        </CardButton>
        {!touch && (
          <span className="ml-auto shrink-0 text-2xs whitespace-nowrap text-ink-4">
            esc to deny
          </span>
        )}
      </div>
    </div>
  );
}

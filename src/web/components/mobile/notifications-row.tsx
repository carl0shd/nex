import { Bell, X } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { IconButton } from "@/components/atoms/icon-button";

export function NotificationsRow({
  busy,
  failed,
  onTurnOn,
  onDismiss,
}: {
  busy: boolean;
  failed: boolean;
  onTurnOn: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="mx-1 mt-3 flex items-center gap-3 rounded-panel bg-surface py-2 pr-1.5 pl-3.5 shadow-hairline">
      <Bell width={18} height={18} strokeWidth={2} className="shrink-0 text-ink-3" />
      <p className="min-w-0 flex-1 text-sm text-ink-2">
        {failed ? "Couldn’t turn on notifications" : "Get notified when a task needs you"}
      </p>
      <Button variant="primary" disabled={busy} onClick={onTurnOn}>
        {failed ? "Try again" : "Turn on"}
      </Button>
      <IconButton aria-label="Not now" onClick={onDismiss} className="size-9">
        <X width={16} height={16} strokeWidth={2.25} />
      </IconButton>
    </div>
  );
}

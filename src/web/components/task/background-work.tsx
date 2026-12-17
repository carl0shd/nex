import type { BackgroundCommand } from "@native/agents/background-commands";
import { Button } from "@/components/atoms/button";
import { Spinner } from "@/components/atoms/spinner";
import { useConversationClock } from "@/components/task/conversation-frozen";
import { useBackgroundCommands } from "@/hooks/use-background-commands";
import { uptime } from "@/lib/uptime";

const UPTIME_TICK_MS = 30_000;

export function BackgroundWork({
  commands,
  now,
  onStop,
}: {
  commands: readonly BackgroundCommand[];
  now: number;
  onStop: (id: string) => void;
}) {
  return (
    <div className="enter-fade flex flex-col">
      {commands.map((command) => (
        <div
          key={command.id}
          title={command.command}
          className="group flex h-7 min-w-0 items-center gap-[9px]"
        >
          <Spinner />
          <span className="truncate text-sm text-ink-3">
            {command.description || command.command}
          </span>
          <span className="shrink-0 text-xs text-ink-4 tabular-nums">
            In the background · {uptime(command.startedAt, now)}
          </span>
          <span className="shrink-0 opacity-0 transition-opacity duration-150 ease-out group-focus-within:opacity-100 group-hover:opacity-100">
            <Button variant="quiet" size="xs" onClick={() => onStop(command.id)}>
              Stop
            </Button>
          </span>
        </div>
      ))}
    </div>
  );
}

export function AppBackgroundWork({
  sessionId,
  className,
}: {
  sessionId: string;
  className?: string;
}) {
  const commands = useBackgroundCommands(sessionId);
  const now = useConversationClock(commands.length > 0 ? UPTIME_TICK_MS : null);
  if (commands.length === 0) return null;
  return (
    <div className={className}>
      <BackgroundWork
        commands={commands}
        now={now}
        onStop={(id) => void window.api.stopAgentTask(sessionId, id)}
      />
    </div>
  );
}

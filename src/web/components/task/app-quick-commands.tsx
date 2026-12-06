import { useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import type { ChipSize } from "@/components/atoms/chip";
import { QuickCommandChips } from "@/components/task/quick-command-chips";
import { useAgentTasks } from "@/hooks/use-agent-tasks";
import { useBackgroundCommands } from "@/hooks/use-background-commands";
import { useTerminalRuntimes } from "@/hooks/use-terminal-runtimes";
import { isChat, sessionPlace } from "@/lib/session-place";
import { useAddProjectStore } from "@/stores/add-project.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

export function AppQuickCommands({
  sessionId,
  size,
  onShowShell,
}: {
  sessionId: string;
  size?: ChipSize;
  onShowShell: (terminalId: string) => void;
}) {
  const session = useWorkspaceStore((s) => s.sessions.find((item) => item.id === sessionId));
  const project = useWorkspaceStore((s) =>
    session ? (sessionPlace(session, s)?.project ?? null) : null,
  );
  const shells = useWorkspaceStore(
    useShallow((s) =>
      s.terminals.filter((item) => item.sessionId === sessionId && item.type === "shell"),
    ),
  );
  const runQuickCommand = useWorkspaceStore((s) => s.runQuickCommand);
  const closeTerminal = useWorkspaceStore((s) => s.closeTerminal);
  const editProject = useAddProjectStore((s) => s.edit);
  const runtimes = useTerminalRuntimes();
  const backgroundCommands = useBackgroundCommands(sessionId);
  const agentTasks = useAgentTasks(sessionId);
  const claudeCommands = useMemo(
    () => [
      ...backgroundCommands,
      ...agentTasks
        .filter((task) => task.background && task.status === "running")
        .map((task) => ({
          id: task.id,
          command: "",
          description: task.description || task.name,
          startedAt: task.startedAt,
          kind: task.kind,
        })),
    ],
    [backgroundCommands, agentTasks],
  );
  if (!session) return null;
  const chat = isChat(session);
  const quickCommands = chat ? [] : (project?.quickCommands ?? []);
  const shellNamed = (name: string) => shells.find((item) => item.name === name);

  return (
    <QuickCommandChips
      size={size}
      commands={quickCommands.map((command) => {
        const shell = shellNamed(command.name);
        const runtime = shell && runtimes[shell.id];
        return {
          name: command.name,
          command: command.command,
          running: Boolean(shell),
          port: runtime?.port,
          startedAt: runtime?.startedAt,
        };
      })}
      claudeCommands={claudeCommands}
      onStopClaude={(id) => void window.api.stopAgentTask(sessionId, id)}
      onOpenTerminal={(name) => {
        const shell = shellNamed(name);
        if (shell) onShowShell(shell.id);
      }}
      onStop={(name) => {
        const shell = shellNamed(name);
        if (shell) void closeTerminal(shell.id);
      }}
      onEdit={project && !chat ? () => editProject(project.id) : undefined}
      onRun={(name) => {
        const command = quickCommands.find((item) => item.name === name);
        if (!command) return;
        void runQuickCommand(sessionId, command).then(onShowShell);
      }}
    />
  );
}

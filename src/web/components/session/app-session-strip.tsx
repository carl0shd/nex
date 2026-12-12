import { useEffect, useState } from "react";
import type { AgentSettings } from "@native/agents/agent-settings";
import type { McpServer } from "@native/agents/mcp-servers";
import type { AgentAccount } from "@native/db/types";
import { AgentChip } from "@/components/agents/agent-chip";
import { EFFORT_LABEL, type Effort } from "@/components/composer/effort";
import { resolveModel } from "@/components/composer/models";
import {
  EnvironmentChip,
  EnvironmentOffChip,
  TaskSessionStrip,
  type SessionInfo,
} from "@/components/session/session-details";
import {
  connectorState,
  envChipLabel,
  needsAttention,
  sqliteTime,
  stripSummary,
} from "@/components/session/strip-labels";
import { useAgentContext } from "@/hooks/use-agent-context";
import { useAgentModels } from "@/hooks/use-agent-models";
import { useNow } from "@/hooks/use-now";
import { useTaskCost } from "@/hooks/use-usage-summary";
import { accountLabel } from "@/lib/accounts";
import { connectorName } from "@/lib/connectors";
import { notifyCompact } from "@/lib/notify";
import { PERMISSION_LABEL, type PermissionMode } from "@/lib/permission-modes";
import { relativeTimeLong } from "@/lib/relative-time";
import { mainAddress, menuServices } from "@/lib/task-environment";
import { formatUsd } from "@/lib/usage";
import { useEnvironmentsStore } from "@/stores/environments.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const SETTINGS_POLL_MS = 10_000;
const CONNECTORS_URL = "https://claude.ai/settings/connectors";

const copy = (text: string, title: string) => {
  void navigator.clipboard.writeText(text);
  notifyCompact({ tone: "green", title });
};

function useAgentSettings(sessionId: string, refreshKey: string): AgentSettings | null {
  const [settings, setSettings] = useState<AgentSettings | null>(null);
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      void Promise.resolve(window.api.getAgentSettings(sessionId))
        .then((next) => !cancelled && next && setSettings(next))
        .catch(() => {});
    load();
    const timer = setInterval(load, SETTINGS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [sessionId, refreshKey]);
  return settings;
}

function useAgentSessionId(sessionId: string, refreshKey: string): string | null {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve(window.api.getTerminalsBySession(sessionId))
      .then((terminals) => {
        const agent = terminals?.find((terminal) => terminal.type === "agent");
        if (!cancelled) setId(agent?.agentSessionId ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sessionId, refreshKey]);
  return id;
}

function useAccounts(): AgentAccount[] {
  const [accounts, setAccounts] = useState<AgentAccount[]>([]);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve(window.api.getAgentAccounts())
      .then((next) => !cancelled && setAccounts(next ?? []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);
  return accounts;
}

function useConnectors(sessionId: string) {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const load = () =>
    void Promise.resolve(window.api.mcpStatus(sessionId))
      .then((next) => next && setServers(next))
      .catch(() => {});
  useEffect(() => {
    let cancelled = false;
    const read = () =>
      void Promise.resolve(window.api.mcpStatus(sessionId))
        .then((next) => !cancelled && next && setServers(next))
        .catch(() => {});
    read();
    const off = window.api.onAgentCommands((info) => {
      if (info.sessionId === sessionId) read();
    });
    return () => {
      cancelled = true;
      if (typeof off === "function") off();
    };
  }, [sessionId]);
  const retry = (name: string) => {
    const server = servers.find((item) => item.name === name);
    if (!server) return;
    setBusy((current) => new Set([...current, name]));
    const request =
      server.status === "needs-auth"
        ? window.api.mcpSignIn(sessionId, name)
        : window.api.mcpReconnect(sessionId, name);
    void request
      .then(setServers)
      .catch(() => notifyCompact({ tone: "red", title: `Couldn’t reach ${connectorName(name)}` }))
      .finally(() => setBusy((current) => new Set([...current].filter((item) => item !== name))));
  };
  return { servers, busy, load, retry };
}

function useEnvironmentChip(
  sessionId: string,
  onOpenInPanel: (url: string) => void,
  onLogs: () => void,
) {
  const env = useEnvironmentsStore((s) => s.tasks[sessionId]);
  const enabled = useEnvironmentsStore((s) => s.status?.enabled ?? false);
  const startTask = useEnvironmentsStore((s) => s.startTask);
  const pauseTask = useEnvironmentsStore((s) => s.pauseTask);
  const restartTask = useEnvironmentsStore((s) => s.restartTask);
  const onBranch = useWorkspaceStore(
    (s) => s.sessions.find((item) => item.id === sessionId)?.kind === "worktree",
  );
  const hasServices = useWorkspaceStore((s) => {
    const projectId = s.sessions.find((item) => item.id === sessionId)?.projectId;
    const project = s.projects.find((item) => item.id === projectId);
    return (project?.environment?.services.length ?? 0) > 0;
  });
  const turnEnvironmentOn = useWorkspaceStore((s) => s.turnEnvironmentOn);

  if (enabled && onBranch && hasServices && (!env || env.status === "none")) {
    return (
      <EnvironmentOffChip
        onStart={() => {
          turnEnvironmentOn(sessionId);
          startTask(sessionId);
        }}
      />
    );
  }
  const label = env && envChipLabel(env);
  if (!env || !label) return null;
  const main = mainAddress(env);
  const paused = env.status === "paused";
  const viewThen = (action: () => void) =>
    void window.api.viewTaskEnvironment(sessionId).then(action);
  return (
    <EnvironmentChip
      label={label}
      services={menuServices(env)}
      paused={paused}
      actions={{
        onOpenService: (url) => viewThen(() => onOpenInPanel(url)),
        onCopyService: (url) => copy(url, "Link copied"),
        onCopyLink: main ? () => copy(main.url, "Link copied") : undefined,
        onOpenWindow: main
          ? () => viewThen(() => void window.api.openExternalUrl(main.url))
          : undefined,
        onRestart: () => restartTask(sessionId),
        onTogglePause: () => (paused ? startTask(sessionId) : pauseTask(sessionId)),
        onLogs,
      }}
    />
  );
}

export function AppSessionStrip({
  sessionId,
  onOpenInPanel,
  onLogs,
  inline = false,
}: {
  sessionId: string;
  inline?: boolean;
  onOpenInPanel: (url: string) => void;
  onLogs: () => void;
}) {
  const session = useWorkspaceStore((s) => s.sessions.find((item) => item.id === sessionId));
  const agent = useWorkspaceStore((s) =>
    s.terminals.find((item) => item.sessionId === sessionId && item.type === "agent"),
  );
  const status = agent?.status ?? "idle";
  const settings = useAgentSettings(sessionId, status);
  const agentSessionId = useAgentSessionId(sessionId, status);
  const accounts = useAccounts();
  const models = useAgentModels();
  const context = useAgentContext(sessionId, Boolean(agent), status);
  const connectors = useConnectors(sessionId);
  const cost = useTaskCost(sessionId);
  const now = useNow(60_000);
  const environment = useEnvironmentChip(sessionId, onOpenInPanel, onLogs);
  if (!session) return null;

  const startedAt = sqliteTime(session.createdAt);
  const account =
    accounts.find((item) => item.id === session.accountId) ??
    (session.accountId ? undefined : accounts.find((item) => item.isDefault));
  const info: SessionInfo | null =
    agent && settings
      ? {
          account: account ? accountLabel(account) : "Claude",
          email: account?.email ?? null,
          mode: PERMISSION_LABEL[settings.mode as PermissionMode] ?? settings.mode,
          model: [
            resolveModel(models, settings.model)?.name ?? settings.model,
            settings.effort && EFFORT_LABEL[settings.effort as Effort],
          ]
            .filter(Boolean)
            .join(" · "),
          cost: cost === null ? null : formatUsd(cost),
          startedAgo: relativeTimeLong(startedAt, now),
          agentSessionId,
        }
      : null;

  return (
    <TaskSessionStrip
      leading={<AgentChip sessionId={sessionId} />}
      environment={session.kind === "chat" ? undefined : environment}
      session={info}
      onCopySessionId={() => agentSessionId && copy(agentSessionId, "Session ID copied")}
      context={context}
      onCompact={agent ? () => void window.api.agentSend(sessionId, "/compact") : undefined}
      connectors={connectors.servers.map((server) => ({
        id: server.name,
        name: connectorName(server.name),
        state: connectorState(server),
        busy: connectors.busy.has(server.name),
      }))}
      onConnectorRetry={connectors.retry}
      onManageConnectors={() => void window.api.openExternalUrl(CONNECTORS_URL)}
      onConnectorsOpen={connectors.load}
      needsAttention={needsAttention(connectors.servers)}
      summary={inline ? undefined : stripSummary(cost, startedAt, now)}
      inline={inline}
    />
  );
}

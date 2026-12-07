import { useState, type ReactNode } from "react";
import type { ContextUsage } from "@native/agents/context-usage";
import { Copy, DollarSign, Globe, Plug, Settings, ShieldCheck, Sparkles } from "lucide-react";
import { ClaudeTile } from "@/components/atoms/agent-tile";
import { Kbd } from "@/components/atoms/kbd";
import { LogoTile } from "@/components/atoms/logo-tile";
import { Meter } from "@/components/atoms/meter";
import { StatusDot } from "@/components/atoms/status-dot";
import { ContextCard } from "@/components/composer/context-card";
import { EnvMenu, type EnvMenuActions, type TaskService } from "@/components/environment/env-menu";
import { AnchoredPopover } from "@/components/primitives/anchored-popover";
import { SessionChip } from "@/components/session/session-chip";
import {
  PopoverAction,
  PopoverRow,
  PopoverRowButton,
  PopoverSeparator,
  SessionPopover,
} from "@/components/session/session-popover";
import { SessionStrip } from "@/components/session/session-strip";
import {
  connectorsLabel,
  sortConnectors,
  type ConnectorState,
  type EnvChipLabel,
} from "@/components/session/strip-labels";

export interface SessionInfo {
  account: string;
  email: string | null;
  mode: string;
  model: string;
  cost: string | null;
  startedAgo: string;
  agentSessionId: string | null;
}

export interface SessionConnector {
  id: string;
  name: string;
  state: ConnectorState;
  busy: boolean;
}

const CONNECTOR_ACTION: Partial<Record<ConnectorState, string>> = {
  "sign-in": "Sign in",
  reconnect: "Reconnect",
};

const CONNECTOR_NOTE: Partial<Record<ConnectorState, string>> = {
  connecting: "Connecting…",
  off: "Off",
};

function ChipPopover({
  open,
  onOpenChange,
  chip,
  align = "end",
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  chip: ReactNode;
  align?: "start" | "end";
  children: ReactNode;
}) {
  return (
    <AnchoredPopover
      open={open}
      onOpenChange={onOpenChange}
      side="bottom"
      align={align}
      strategy="fixed"
      trigger={chip}
    >
      {children}
    </AnchoredPopover>
  );
}

export function EnvironmentChip({
  label,
  services,
  paused,
  actions,
}: {
  label: EnvChipLabel;
  services: readonly TaskService[];
  paused: boolean;
  actions: EnvMenuActions;
}) {
  const [open, setOpen] = useState(false);
  return (
    <ChipPopover
      open={open}
      onOpenChange={setOpen}
      chip={
        <SessionChip open={open} onClick={() => setOpen(!open)} title={label.host}>
          <StatusDot tone={label.tone} />
          <span className="min-w-0 truncate text-ink-2">{label.host}</span>
          <span className="shrink-0 text-ink-4">{label.detail}</span>
        </SessionChip>
      }
    >
      <EnvMenu
        services={services}
        paused={paused}
        actions={actions}
        onClose={() => setOpen(false)}
      />
    </ChipPopover>
  );
}

export function EnvironmentOffChip({ onStart }: { onStart: () => void }) {
  return (
    <SessionChip popup={false} onClick={onStart}>
      <Globe width={12} height={12} strokeWidth={2} className="text-ink-4" />
      Start environment
    </SessionChip>
  );
}

export function SessionInfoPopover({
  session,
  onCopySessionId,
}: {
  session: SessionInfo;
  onCopySessionId: () => void;
}) {
  return (
    <SessionPopover title="Session" meta={`started ${session.startedAgo}`}>
      <PopoverRow
        leading={<ClaudeTile size={16} />}
        label={session.email ? `${session.account} · ${session.email}` : session.account}
      />
      <PopoverRow
        leading={<ShieldCheck width={13} height={13} strokeWidth={2} />}
        label={session.mode}
        trailing={<Kbd>⇧⇥</Kbd>}
      />
      <PopoverRow
        leading={<Sparkles width={13} height={13} strokeWidth={2} />}
        label={session.model}
      />
      {session.cost && (
        <PopoverRow
          leading={<DollarSign width={13} height={13} strokeWidth={2} />}
          label="This conversation"
          trailing={<span className="text-xs text-ink-4 tabular-nums">{session.cost}</span>}
        />
      )}
      {session.agentSessionId && (
        <>
          <PopoverSeparator />
          <PopoverAction
            icon={Copy}
            label="Copy session ID"
            meta={session.agentSessionId.slice(0, 8)}
            onClick={onCopySessionId}
          />
        </>
      )}
    </SessionPopover>
  );
}

export function ConnectorsPopover({
  connectors,
  onRetry,
  onManage,
}: {
  connectors: readonly SessionConnector[];
  onRetry: (id: string) => void;
  onManage: () => void;
}) {
  const connected = connectors.filter((connector) => connector.state === "connected").length;
  return (
    <SessionPopover
      title="Connectors"
      meta={`${connected} connected`}
      footer={<PopoverAction icon={Settings} label="Manage connectors" onClick={onManage} />}
    >
      {sortConnectors(connectors).map((connector) => {
        const action = CONNECTOR_ACTION[connector.state];
        const note = CONNECTOR_NOTE[connector.state];
        return (
          <PopoverRow
            key={connector.id}
            leading={
              <LogoTile size="md" className="bg-transparent">
                {connector.name.charAt(0)}
              </LogoTile>
            }
            label={connector.name}
            trailing={
              action ? (
                <PopoverRowButton
                  tone="orange"
                  busy={connector.busy}
                  onClick={() => onRetry(connector.id)}
                >
                  {action}
                </PopoverRowButton>
              ) : (
                note && <span className="text-xs text-ink-4">{note}</span>
              )
            }
          />
        );
      })}
    </SessionPopover>
  );
}

type StripChip = "session" | "context" | "connectors";

export function TaskSessionStrip({
  leading,
  environment,
  session,
  onCopySessionId,
  context,
  onCompact,
  connectors,
  onConnectorRetry,
  onManageConnectors,
  onConnectorsOpen,
  needsAttention,
  summary,
  inline = false,
}: {
  leading?: ReactNode;
  environment?: ReactNode;
  session: SessionInfo | null;
  onCopySessionId: () => void;
  context: ContextUsage | null;
  onCompact?: () => void;
  connectors: readonly SessionConnector[];
  onConnectorRetry: (id: string) => void;
  onManageConnectors: () => void;
  onConnectorsOpen: () => void;
  needsAttention: boolean;
  summary?: string;
  inline?: boolean;
}) {
  const [open, setOpen] = useState<StripChip | null>(null);
  const props = (chip: StripChip) => ({
    open: open === chip,
    onOpenChange: (next: boolean) => setOpen(next ? chip : null),
  });
  const toggle = (chip: StripChip) => () => {
    if (chip === "connectors" && open !== chip) onConnectorsOpen();
    setOpen((current) => (current === chip ? null : chip));
  };
  const close = (action: () => void) => () => {
    setOpen(null);
    action();
  };

  return (
    <SessionStrip summary={summary} inline={inline}>
      {leading}
      {environment}
      {session && (
        <ChipPopover
          {...props("session")}
          chip={
            <SessionChip open={open === "session"} onClick={toggle("session")}>
              <ClaudeTile size={16} />
              <span className="min-w-0 truncate">
                {session.account} · {session.model.split(" · ")[0]}
              </span>
            </SessionChip>
          }
        >
          <SessionInfoPopover session={session} onCopySessionId={close(onCopySessionId)} />
        </ChipPopover>
      )}
      {context && (
        <ChipPopover
          {...props("context")}
          chip={
            <SessionChip open={open === "context"} onClick={toggle("context")}>
              <Meter value={context.percent} tone="blue" width={28} showValue={false} />
              <span className="tabular-nums">{context.percent}% context</span>
            </SessionChip>
          }
        >
          <ContextCard usage={context} onCompact={onCompact && close(onCompact)} />
        </ChipPopover>
      )}
      {connectors.length > 0 && (
        <ChipPopover
          {...props("connectors")}
          chip={
            <SessionChip
              open={open === "connectors"}
              onClick={toggle("connectors")}
              title={connectors.map((connector) => connector.name).join(", ")}
            >
              <Plug width={12} height={12} strokeWidth={2} />
              {connectorsLabel(connectors.length)}
              {needsAttention && <StatusDot tone="orange" />}
            </SessionChip>
          }
        >
          <ConnectorsPopover
            connectors={connectors}
            onRetry={onConnectorRetry}
            onManage={close(onManageConnectors)}
          />
        </ChipPopover>
      )}
    </SessionStrip>
  );
}

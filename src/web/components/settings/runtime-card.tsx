import { Container } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { ValuePill } from "@/components/atoms/value-pill";
import type { AddressesState, EngineView } from "@/lib/environments";
import { cn } from "@/lib/utils";

type Health = { label: string; tone: "green" | "orange" | "neutral" };

function health(engine: EngineView, addresses: AddressesState | null, blocked?: string): Health {
  if (engine.state === "missing") return { label: "Not installed", tone: "neutral" };
  if (engine.state === "stopped") return { label: "Not running", tone: "neutral" };
  if (addresses && addresses !== "registered")
    return { label: ".nex addresses off", tone: "orange" };
  if (blocked) return { label: "Port in use", tone: "orange" };
  return { label: "Healthy", tone: "green" };
}

function summary(engine: EngineView, running: number): string {
  if (engine.state === "missing") return "Install OrbStack or Docker Desktop to run environments";
  if (engine.state === "stopped") return "Claude can’t start environments until it runs";
  const parts = [engine.version ? `Docker ${engine.version}` : "Docker"];
  if (running > 0)
    parts.push(`${running} ${running === 1 ? "environment" : "environments"} running`);
  return parts.join(" · ");
}

export function RuntimeCard({
  engine,
  addresses,
  running,
  blocked,
  opening = false,
  onOpen,
  onRepair,
}: {
  engine: EngineView;
  addresses: AddressesState | null;
  running: number;
  blocked?: string;
  opening?: boolean;
  onOpen?: () => void;
  onRepair?: () => void;
}) {
  const live = engine.state === "running";
  const status = health(engine, addresses, blocked);
  return (
    <div className="flex items-center gap-3 rounded-panel bg-surface px-4 py-3.5 shadow-card">
      <span
        className={cn(
          "flex size-8 shrink-0 items-center justify-center rounded-control",
          live ? "bg-green-tint text-green" : "bg-hover text-ink-3",
        )}
      >
        <Container width={15} height={15} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex items-center gap-2 text-sm font-medium text-ink">
          <span className="truncate" title={engine.label}>
            {engine.label}
          </span>
          <ValuePill tone={status.tone}>{status.label}</ValuePill>
        </span>
        <span className="text-xs text-ink-3 tabular-nums">{summary(engine, running)}</span>
        {blocked && live && (
          <span title={blocked} className="truncate text-xs text-orange">
            {blocked}
          </span>
        )}
      </span>
      {live && addresses && addresses !== "registered" && (
        <Button variant="quiet" size="sm" disabled={addresses === "repairing"} onClick={onRepair}>
          {addresses === "repairing" ? "Repairing…" : "Repair"}
        </Button>
      )}
      {engine.state === "stopped" && engine.canOpen && (
        <Button size="sm" disabled={opening} onClick={onOpen}>
          {opening ? "Opening…" : `Open ${engine.label}`}
        </Button>
      )}
    </div>
  );
}

import type { ReactNode } from "react";
import { Container, Database, Globe, Package } from "lucide-react";
import { Button } from "@/components/atoms/button";
import { StatusDot } from "@/components/atoms/status-dot";
import {
  IconTile,
  InstallRow,
  OnboardingCard as Card,
} from "@/components/onboarding/onboarding-card";
import { OnboardingStep } from "@/components/onboarding/onboarding-step";
import {
  addressesDetail,
  engineDetail,
  type AddressesState,
  type EngineView,
} from "@/lib/environments";

const EXAMPLE_TASKS = [62, 46, 54];
const EXAMPLE_SERVICES = ["app", "api", "database"];

function PreviewChip({ children }: { children: ReactNode }) {
  return (
    <span className="flex h-[22px] max-w-[120px] items-center gap-1.5 rounded-full px-2 text-2xs text-ink-2 shadow-[inset_0_0_0_1px_var(--line-strong)]">
      {children}
    </span>
  );
}

function PreviewTask({ width, ready }: { width: number; ready: boolean }) {
  const tone = ready ? "green" : "idle";
  return (
    <div className="flex flex-col gap-2.5 rounded-field bg-inset px-3.5 py-3 shadow-hairline">
      <div className="flex items-center gap-2.5">
        <StatusDot tone={tone} />
        <span aria-hidden className="h-2 rounded-full bg-hover-2" style={{ width: `${width}%` }} />
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-2xs text-ink-4">
          <Globe width={11} height={11} strokeWidth={2} />
          Own address
        </span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="flex min-w-0 flex-1 flex-wrap gap-1.5">
          {EXAMPLE_SERVICES.map((service) => (
            <PreviewChip key={service}>
              <StatusDot tone={tone} size={5} />
              <span className="truncate">{service}</span>
            </PreviewChip>
          ))}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-2xs text-ink-4">
          <Database width={11} height={11} strokeWidth={2} />
          Own database
        </span>
      </div>
    </div>
  );
}

function EnvPreview({ project, engine }: { project: string; engine: EngineView }) {
  const ready = engine.state === "running";
  return (
    <figure className="m-0 flex flex-col gap-5 rounded-sheet bg-surface p-7 shadow-raised">
      <div className="flex items-center gap-3">
        <IconTile icon={Package} tone={ready ? "green" : "neutral"} />
        <span className="flex min-w-0 flex-col">
          <span className="flex min-w-0 text-sm font-semibold text-ink">
            <span className="truncate" title={project}>
              {project}
            </span>
            <span className="shrink-0 font-normal text-ink-3">&nbsp;· several tasks at once</span>
          </span>
          <span className="text-xs text-ink-4">
            {ready ? `On ${engine.label}` : "Waiting for Docker"}
          </span>
        </span>
      </div>
      <div className="ml-3.5 flex flex-col gap-2.5 border-l border-line-strong pl-6">
        {EXAMPLE_TASKS.map((width) => (
          <PreviewTask key={width} width={width} ready={ready} />
        ))}
      </div>
      <figcaption className="text-xs leading-[18px] text-ink-3">
        Claude starts each task’s services in their own containers, and Nex shows their state and
        gives each task its own address.
      </figcaption>
    </figure>
  );
}

function stepCopy(engine: EngineView): { title: string; description: string } {
  if (engine.state === "running") {
    return {
      title: `Environments run on ${engine.label}`,
      description: `Claude starts each task’s services in ${engine.label}, with their own containers and database. Nex follows them: their steps, their state and an address for each task.`,
    };
  }
  if (engine.state === "stopped") {
    return {
      title: `Open ${engine.label} for environments`,
      description: `Claude runs each task’s services in ${engine.label}, which isn’t running right now. Tasks work without it, and you can open it later.`,
    };
  }
  return {
    title: "Environments need Docker",
    description:
      "Install OrbStack or Docker Desktop so Claude can run each task’s services in their own containers. Tasks work without it.",
  };
}

export function EnvironmentsStep({
  project,
  engine,
  addresses,
  onOpenEngine,
  onTurnOnAddresses,
  onBack,
  onContinue,
}: {
  project: string;
  engine: EngineView;
  addresses: AddressesState | null;
  onOpenEngine?: () => void;
  onTurnOnAddresses?: () => void;
  onBack?: () => void;
  onContinue?: () => void;
}) {
  const copy = stepCopy(engine);
  return (
    <OnboardingStep
      step={4}
      title={copy.title}
      description={copy.description}
      onBack={onBack}
      primary={{ label: "Continue", onClick: onContinue }}
      aside={<EnvPreview project={project} engine={engine} />}
    >
      <Card className="[&>*+*]:border-t [&>*+*]:border-line">
        <InstallRow
          icon={Container}
          tone={engine.state === "running" ? "green" : "neutral"}
          title={engine.label}
          detail={engineDetail(engine)}
          trailing={
            engine.state === "stopped" &&
            engine.canOpen && (
              <Button variant="secondary" size="sm" onClick={onOpenEngine}>
                Open
              </Button>
            )
          }
        />
        {addresses && (
          <InstallRow
            icon={Globe}
            tone={addresses === "registered" ? "green" : "neutral"}
            title=".nex addresses"
            detail={addressesDetail(addresses)}
            trailing={
              addresses !== "registered" && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={addresses === "repairing"}
                  onClick={onTurnOnAddresses}
                >
                  {addresses === "repairing" ? "Turning on…" : "Turn on"}
                </Button>
              )
            }
          />
        )}
      </Card>
    </OnboardingStep>
  );
}

import { CircleAlert, Folder, LayoutGrid, User } from "lucide-react";
import type { MemoryHit } from "@native/memory/types";
import { Orbit } from "@/components/atoms/orbit";
import { Switch } from "@/components/atoms/switch";
import { MemorySavedRow, MemoryUsedRow } from "@/components/memory/memory-rows";
import { IconTile, InstallRow, OnboardingCard } from "@/components/onboarding/onboarding-card";
import { OnboardingStep, type StepAction } from "@/components/onboarding/onboarding-step";

export type MemoryStepPhase = "offer" | "running" | "ready" | "failed";

function exampleHit(title: string, label: string, layer: MemoryHit["source"]["layer"]): MemoryHit {
  return {
    brain: label,
    path: title,
    title,
    source: { layer, name: label, label },
    updatedAt: null,
  };
}

function MemoryPreview({ workspace, project }: { workspace: string; project: string | null }) {
  const used = [
    exampleHit("Prefers small pull requests with a test for each fix", "Personal", "personal"),
    exampleHit("Release notes are written for users, never about the code", workspace, "workspace"),
  ];
  const saved = exampleHit(
    "The login redirect keeps the next param",
    project ?? workspace,
    project ? "project" : "workspace",
  );
  return (
    <figure className="m-0 flex w-[440px] flex-col gap-5 rounded-sheet bg-surface p-7 shadow-raised">
      <div inert className="flex flex-col gap-1">
        <MemoryUsedRow hits={used} onOpen={() => {}} />
        <span className="py-1 text-sm leading-6 text-ink-2">
          Fixed the redirect and added a test, in a small pull request as you like.
        </span>
        <MemorySavedRow hit={saved} onOpen={() => {}} />
      </div>
      <figcaption className="text-xs leading-[18px] text-ink-3">
        Claude looks things up before it answers and saves what it learns as it works. You can read,
        change or forget any memory from search.
      </figcaption>
    </figure>
  );
}

export function MemoryStep({
  phase,
  detail,
  error,
  workspace,
  project,
  projectOn,
  onProjectChange,
  onBack,
  onTurnOn,
  onSkip,
  onContinue,
}: {
  phase: MemoryStepPhase;
  detail?: string | null;
  error?: string | null;
  workspace: string;
  project: string | null;
  projectOn: boolean;
  onProjectChange: (on: boolean) => void;
  onBack?: () => void;
  onTurnOn?: () => void;
  onSkip?: () => void;
  onContinue?: () => void;
}) {
  const ready = phase === "ready";
  const tone = ready ? "green" : "neutral";
  const copy: Record<MemoryStepPhase, { title: string; description: string }> = {
    offer: {
      title: "Let Claude remember",
      description:
        "What you teach Claude in one task or chat comes back in the next: how you like things done, decisions about your code, things to avoid. It all stays on this Mac.",
    },
    running: {
      title: "Setting up memory",
      description: detail ?? "Getting memory ready on this Mac…",
    },
    ready: {
      title: "Memory is on",
      description: "Claude starts remembering from your first task.",
    },
    failed: {
      title: "Memory couldn’t be set up",
      description: error ?? "Try again, or turn it on later from Settings.",
    },
  };
  const skip: StepAction = { label: "Not now", onClick: onSkip };
  const actions: Record<MemoryStepPhase, { primary: StepAction; secondary?: StepAction }> = {
    offer: { primary: { label: "Turn on", onClick: onTurnOn }, secondary: skip },
    running: { primary: { label: "Continue", disabled: true } },
    ready: { primary: { label: "Continue", onClick: onContinue } },
    failed: { primary: { label: "Try again", onClick: onTurnOn }, secondary: skip },
  };

  return (
    <OnboardingStep
      step={5}
      title={copy[phase].title}
      description={copy[phase].description}
      onBack={onBack}
      {...actions[phase]}
      aside={<MemoryPreview workspace={workspace} project={project} />}
    >
      {phase === "failed" ? (
        <OnboardingCard className="flex items-start gap-3 px-4 py-3.5">
          <IconTile icon={CircleAlert} tone="orange" />
          <span className="text-xs leading-[18px] text-ink-3">
            Tasks and chats work as usual without it. Memory can be turned on later from Settings.
          </span>
        </OnboardingCard>
      ) : (
        <div className="flex flex-col gap-2">
          <span className="flex items-center gap-2 text-xs font-medium text-ink-3">
            {phase === "running" ? (
              <>
                <Orbit size="sm" />
                {detail ?? "Downloading"}
              </>
            ) : (
              "Three places Claude remembers"
            )}
          </span>
          <OnboardingCard className="[&>*+*]:border-t [&>*+*]:border-line">
            <InstallRow
              icon={User}
              tone={tone}
              title="Personal"
              detail="Follows you into every task and chat"
            />
            <InstallRow
              icon={LayoutGrid}
              tone={tone}
              title={
                <span className="truncate" title={workspace}>
                  {workspace}
                </span>
              }
              detail="Shared by everything in this workspace"
            />
            {project && (
              <InstallRow
                icon={Folder}
                tone={ready && projectOn ? "green" : "neutral"}
                title={
                  <span className="truncate" title={project}>
                    {project}
                  </span>
                }
                detail="Only what’s specific to this project"
                trailing={
                  <Switch
                    size="sm"
                    label={`Memory for ${project}`}
                    checked={projectOn}
                    onChange={onProjectChange}
                  />
                }
              />
            )}
          </OnboardingCard>
        </div>
      )}
    </OnboardingStep>
  );
}

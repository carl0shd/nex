import { useState, type ReactNode } from "react";
import {
  ArrowLeft,
  ArrowUp,
  GitPullRequest,
  Globe,
  Minus,
  Pause,
  Pencil,
  Play,
  RotateCw,
  Square,
  X,
} from "lucide-react";
import { IconButton } from "@/components/atoms/icon-button";
import { InlineRename } from "@/components/atoms/inline-rename";
import { Spinner } from "@/components/atoms/spinner";
import { StatusDot } from "@/components/atoms/status-dot";
import type { TaskStatus } from "@/components/task/task-header";
import { TaskStatusPill } from "@/components/task-view/task-view-header";
import { BottomSheet } from "@/components/primitives/bottom-sheet";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/primitives/menu";
import { commandsLabel, type EnvControls } from "@/lib/mobile-actions";

export interface CommandRow {
  name: string;
  running: boolean;
  port: number | null;
}

type View = "main" | "commands" | "environment" | "rename";

export interface ActionsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  status: TaskStatus;
  meta: ReactNode;
  chat: boolean;
  commits: string | null;
  pushing: boolean;
  onPush: () => void;
  openingPullRequest: boolean;
  onPullRequest: () => void;
  commands: readonly CommandRow[];
  onToggleCommand: (command: CommandRow) => void;
  env: EnvControls | null;
  onEnvStart: () => void;
  onEnvPause: () => void;
  onEnvRestart: (service?: string) => void;
  onRename: (title: string) => void;
  onMinimize: () => void;
  onClose: () => void;
}

const busy = (working: boolean, label: string | null) =>
  working ? <Spinner /> : label && <span className="truncate">{label}</span>;

function SubHeader({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <div className="flex h-11 items-center gap-1 px-0.5">
      <IconButton aria-label="Back" onClick={onBack} className="size-9 text-ink-2">
        <ArrowLeft width={18} height={18} strokeWidth={2} />
      </IconButton>
      <span className="text-md font-semibold text-ink">{title}</span>
    </div>
  );
}

function Header({ title, status, meta }: Pick<ActionsSheetProps, "title" | "status" | "meta">) {
  return (
    <div className="flex flex-col gap-1 px-2.5 pt-1 pb-2">
      <span className="truncate text-md font-semibold text-ink" title={title}>
        {title}
      </span>
      <span className="flex min-w-0 items-center gap-[5px] text-xs whitespace-nowrap text-ink-4">
        <TaskStatusPill status={status} className="h-[18px] text-3xs" />
        {meta}
      </span>
    </div>
  );
}

function MainActions(props: ActionsSheetProps & { show: (view: View) => void }) {
  const { chat, env, commands, show } = props;
  return (
    <>
      <Header title={props.title} status={props.status} meta={props.meta} />
      <Menu>
        {!chat && (
          <>
            <MenuItem
              icon={ArrowUp}
              meta={busy(props.pushing, props.commits)}
              onSelect={props.onPush}
            >
              Push
            </MenuItem>
            <MenuItem
              icon={GitPullRequest}
              meta={busy(props.openingPullRequest, null)}
              onSelect={props.onPullRequest}
            >
              Create pull request
            </MenuItem>
            {commands.length > 0 && (
              <MenuItem
                icon={Play}
                meta={
                  <span className="truncate">
                    {commandsLabel(commands.map((command) => command.name))}
                  </span>
                }
                onSelect={() => show("commands")}
              >
                Run a quick command
              </MenuItem>
            )}
            <MenuSeparator />
            {env && (
              <MenuItem
                icon={Globe}
                meta={
                  <>
                    <StatusDot tone={env.tone} />
                    {env.label}
                  </>
                }
                onSelect={() => show("environment")}
              >
                Environment
              </MenuItem>
            )}
          </>
        )}
        <MenuItem icon={Pencil} onSelect={() => show("rename")}>
          Rename
        </MenuItem>
        <MenuItem icon={Minus} onSelect={props.onMinimize}>
          Minimize
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={X} danger onSelect={props.onClose}>
          {chat ? "Close chat" : "Close task"}
        </MenuItem>
      </Menu>
    </>
  );
}

function CommandActions({
  commands,
  onToggleCommand,
}: Pick<ActionsSheetProps, "commands" | "onToggleCommand">) {
  return (
    <Menu>
      {commands.map((command) => (
        <MenuItem
          key={command.name}
          icon={command.running ? Square : Play}
          meta={
            command.running && (
              <>
                <StatusDot tone="green" />
                {command.port ? `Running · :${command.port}` : "Running"}
              </>
            )
          }
          onSelect={() => onToggleCommand(command)}
        >
          {command.name}
        </MenuItem>
      ))}
    </Menu>
  );
}

function EnvironmentActions({
  env,
  onEnvStart,
  onEnvPause,
  onEnvRestart,
}: Pick<ActionsSheetProps, "onEnvStart" | "onEnvPause" | "onEnvRestart"> & {
  env: EnvControls;
}) {
  return (
    <Menu>
      {env.start && (
        <MenuItem icon={Play} onSelect={onEnvStart}>
          Start
        </MenuItem>
      )}
      {env.resume && (
        <MenuItem icon={Play} onSelect={onEnvStart}>
          Resume
        </MenuItem>
      )}
      {env.pause && (
        <MenuItem icon={Pause} onSelect={onEnvPause}>
          Pause
        </MenuItem>
      )}
      {env.restart && (
        <MenuItem icon={RotateCw} onSelect={() => onEnvRestart()}>
          Restart
        </MenuItem>
      )}
      {env.services.length > 1 && (
        <>
          <MenuSeparator />
          <MenuLabel>Restart one service</MenuLabel>
          {env.services.map((service) => (
            <MenuItem key={service} icon={RotateCw} onSelect={() => onEnvRestart(service)}>
              {service}
            </MenuItem>
          ))}
        </>
      )}
    </Menu>
  );
}

function ActionsBody(props: ActionsSheetProps) {
  const [view, setView] = useState<View>("main");
  const back = () => setView("main");
  if (view === "commands") {
    return (
      <>
        <SubHeader title="Quick commands" onBack={back} />
        <CommandActions commands={props.commands} onToggleCommand={props.onToggleCommand} />
      </>
    );
  }
  if (view === "environment" && props.env) {
    return (
      <>
        <SubHeader title={`Environment · ${props.env.label}`} onBack={back} />
        <EnvironmentActions
          env={props.env}
          onEnvStart={props.onEnvStart}
          onEnvPause={props.onEnvPause}
          onEnvRestart={props.onEnvRestart}
        />
      </>
    );
  }
  if (view === "rename") {
    return (
      <>
        <SubHeader title="Rename" onBack={back} />
        <div className="flex px-2.5 pt-1 pb-2">
          <InlineRename
            name={props.title}
            label="Title"
            className="h-11 rounded-field px-3 text-md"
            onDone={(title) => (title ? props.onRename(title) : back())}
          />
        </div>
      </>
    );
  }
  return <MainActions {...props} show={setView} />;
}

export function ActionsSheet(props: ActionsSheetProps) {
  return (
    <BottomSheet open={props.open} onOpenChange={props.onOpenChange}>
      <ActionsBody {...props} />
    </BottomSheet>
  );
}

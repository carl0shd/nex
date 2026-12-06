import { useEffect, useRef, useState } from "react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { ArrowLeft, Clock, Folder, KeyRound, Plug, Sparkles } from "lucide-react";
import { IconButton } from "@/components/atoms/icon-button";
import { ClaudeTile } from "@/components/atoms/agent-tile";
import { Button } from "@/components/atoms/button";
import { AgentLookPicker } from "@/components/agents/agent-look-picker";
import {
  AgentSelect,
  AgentSwitchRow,
  AgentTextArea,
  NameChecklist,
} from "@/components/agents/agent-fields";
import { TriggersEditor } from "@/components/agents/agent-triggers";
import { WorkspacePill, type PillWorkspace } from "@/components/agents/workspace-pill";
import { EFFORT_LABEL, EFFORTS, type Effort } from "@/components/composer/effort";
import type { ModelOption } from "@/components/composer/model-menu";
import { SetupSection } from "@/components/projects/setup-section";
import {
  accountPhrase,
  connectorsPhrase,
  formProblem,
  modelPhrase,
  projectPhrase,
  triggersPhrase,
  type AgentForm,
} from "@/lib/agent-form";
import { PERMISSION_LABEL, PERMISSION_MODES, type PermissionMode } from "@/lib/permission-modes";

export interface AgentDialogOptions {
  workspaces: readonly PillWorkspace[];
  projects: readonly { id: string; name: string; workspaceId: string }[];
  accounts: readonly { id: string; name: string }[];
  models: readonly ModelOption[];
  connectors: readonly string[];
  defaults: { model: string; effort: string; mode: string };
}

type Section = "model" | "project" | "connectors" | "account" | "triggers";

const NO_PROJECT = "none";
const DEFAULT_ACCOUNT = "default";

const effortLabel = (effort: string) => EFFORT_LABEL[effort as Effort] ?? effort;
const modeLabel = (mode: string) => PERMISSION_LABEL[mode as PermissionMode] ?? mode;

function ModelEditor({
  form,
  options,
  onChange,
}: {
  form: AgentForm;
  options: AgentDialogOptions;
  onChange: (patch: Partial<AgentForm>) => void;
}) {
  const { models, defaults } = options;
  const modelName = (id: string) => models.find((model) => model.id === id)?.name ?? id;
  const chosen = models.find((model) => model.id === (form.model || defaults.model));
  const efforts = EFFORTS.filter((effort) => !chosen?.efforts || chosen.efforts.includes(effort));
  const modes = PERMISSION_MODES.filter((mode) => mode !== "auto" || chosen?.autoMode !== false);
  const known = models.some((model) => model.id === form.model);
  return (
    <>
      <AgentSelect
        label="Model"
        value={form.model}
        options={[
          { value: "", label: `Default · ${modelName(defaults.model)}` },
          ...models.map((model) => ({ value: model.id, label: model.name })),
          ...(form.model && !known ? [{ value: form.model, label: form.model }] : []),
        ]}
        onChange={(model) => onChange({ model })}
      />
      <AgentSelect
        label="Effort"
        value={form.effort}
        options={[
          { value: "", label: `Default · ${effortLabel(defaults.effort)}` },
          ...efforts.map((effort) => ({ value: effort, label: EFFORT_LABEL[effort] })),
        ]}
        onChange={(effort) => onChange({ effort })}
      />
      <AgentSelect
        label="Permissions"
        value={form.mode}
        options={[
          { value: "", label: `Default · ${modeLabel(defaults.mode)}` },
          ...modes.map((mode) => ({ value: mode, label: PERMISSION_LABEL[mode] })),
        ]}
        onChange={(mode) => onChange({ mode })}
      />
    </>
  );
}

export function AgentDialog({
  editing,
  initial,
  options,
  saving,
  now,
  onSave,
  onCancel,
  onBack,
  onDelete,
  onCreateWithClaude,
  onRunNow,
}: {
  editing: boolean;
  initial: AgentForm;
  options: AgentDialogOptions;
  saving: boolean;
  now: Date;
  onSave: (form: AgentForm) => void;
  onCancel: () => void;
  onBack?: () => void;
  onDelete?: () => void;
  onCreateWithClaude?: (workspaceId: string) => void;
  onRunNow?: (scheduleId: string) => void;
}) {
  const [form, setForm] = useState(initial);
  const [open, setOpen] = useState<Section | null>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => nameRef.current?.focus({ preventScroll: true }), []);

  const change = (patch: Partial<AgentForm>) => setForm((current) => ({ ...current, ...patch }));
  const toggle = (section: Section) => () =>
    setOpen((current) => (current === section ? null : section));
  const problem = formProblem(form);
  const save = () => {
    if (!problem && !saving) onSave(form);
  };
  useHotkey("Escape", onCancel, { target: dialogRef });
  useHotkey("Mod+Enter", save, { target: dialogRef });

  const projects = options.projects.filter((project) => project.workspaceId === form.workspaceId);
  const project = projects.find((item) => item.id === form.projectId);
  const account = options.accounts.find((item) => item.id === form.accountId);
  const modelName = options.models.find((model) => model.id === form.model)?.name;

  return (
    <div
      role="dialog"
      aria-label={editing ? `Edit ${initial.name}` : "New agent"}
      ref={dialogRef}
      tabIndex={-1}
      className="enter-pop relative flex max-h-[min(100%,720px)] w-[580px] flex-col rounded-sheet bg-surface-raised shadow-modal outline-none"
      style={{ transformOrigin: "top center" }}
    >
      <div className="flex shrink-0 items-center gap-3 pt-5 pr-[18px] pb-1 pl-[22px]">
        {onBack && (
          <IconButton aria-label="Back" title="Back" onClick={onBack} className="-mr-1 -ml-1.5">
            <ArrowLeft width={15} height={15} strokeWidth={2} />
          </IconButton>
        )}
        <AgentLookPicker icon={form.icon} color={form.color} onChange={(look) => change(look)} />
        <input
          ref={nameRef}
          aria-label="Name"
          placeholder={editing ? "Name" : "Name your new agent"}
          value={form.name}
          onChange={(event) => change({ name: event.target.value })}
          className="min-w-0 flex-1 bg-transparent text-lg font-semibold tracking-[-0.012em] text-ink outline-none select-text placeholder:font-medium placeholder:text-ink-4"
        />
        <WorkspacePill
          workspaces={options.workspaces}
          value={form.workspaceId}
          onChange={editing ? undefined : (workspaceId) => change({ workspaceId, projectId: null })}
        />
      </div>

      <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto pt-3 [scrollbar-gutter:stable]">
        <div className="pr-[14px] pl-[22px]">
          <AgentTextArea
            aria-label="Instructions"
            placeholder="What should it do? Brief it like a teammate: what to look at, what to do and how to report back."
            value={form.instructions}
            onChange={(event) => change({ instructions: event.target.value })}
          />
        </div>
        <div className="flex flex-col pt-4 pr-[14px] pb-1 pl-[22px]">
          <span className="px-0.5 pb-1.5 text-xs text-ink-3">How it runs</span>
          <div className="-mx-2.5 flex flex-col gap-0.5">
            <SetupSection
              icon={Sparkles}
              phrase={modelPhrase({
                model: form.model ? (modelName ?? form.model) : null,
                effort: form.effort ? effortLabel(form.effort) : null,
                mode: form.mode ? modeLabel(form.mode) : null,
              })}
              open={open === "model"}
              onToggle={toggle("model")}
            >
              <ModelEditor form={form} options={options} onChange={change} />
            </SetupSection>
            <SetupSection
              icon={Folder}
              phrase={projectPhrase(project?.name ?? null)}
              open={open === "project"}
              onToggle={toggle("project")}
            >
              <AgentSelect
                label="Project"
                value={form.projectId ?? NO_PROJECT}
                options={[
                  { value: NO_PROJECT, label: "No project" },
                  ...projects.map((item) => ({ value: item.id, label: item.name })),
                ]}
                onChange={(projectId) =>
                  change({ projectId: projectId === NO_PROJECT ? null : projectId })
                }
              />
            </SetupSection>
            <SetupSection
              icon={Plug}
              phrase={connectorsPhrase(form.mcpServers)}
              open={open === "connectors"}
              onToggle={toggle("connectors")}
            >
              <AgentSwitchRow
                label="Every connector"
                checked={form.mcpServers === null}
                onChange={(every) => change({ mcpServers: every ? null : [] })}
              />
              {form.mcpServers !== null && (
                <NameChecklist
                  names={options.connectors}
                  checked={form.mcpServers}
                  onChange={(mcpServers) => change({ mcpServers })}
                  addLabel="Add a connector by name"
                />
              )}
            </SetupSection>
            {options.accounts.length > 1 && (
              <SetupSection
                icon={KeyRound}
                phrase={accountPhrase(account?.name ?? null)}
                open={open === "account"}
                onToggle={toggle("account")}
              >
                <AgentSelect
                  label="Account"
                  value={form.accountId ?? DEFAULT_ACCOUNT}
                  options={[
                    { value: DEFAULT_ACCOUNT, label: "Default account" },
                    ...options.accounts.map((item) => ({ value: item.id, label: item.name })),
                  ]}
                  onChange={(accountId) =>
                    change({ accountId: accountId === DEFAULT_ACCOUNT ? null : accountId })
                  }
                />
              </SetupSection>
            )}
            <SetupSection
              icon={Clock}
              phrase={triggersPhrase(form.triggers)}
              open={open === "triggers"}
              onToggle={toggle("triggers")}
            >
              <TriggersEditor
                value={form.triggers}
                onChange={(triggers) => change({ triggers })}
                onRunNow={editing ? onRunNow : undefined}
                now={now}
              />
            </SetupSection>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 px-[22px] pt-3.5 pb-5">
        {confirmingDelete ? (
          <>
            <span className="min-w-0 truncate text-sm text-ink-2">
              Delete {initial.name}? Its chats stay.
            </span>
            <span className="ml-auto" />
            <Button size="sm" className="h-8" onClick={() => setConfirmingDelete(false)}>
              Keep it
            </Button>
            <Button variant="danger" size="sm" className="h-8" onClick={onDelete}>
              Delete
            </Button>
          </>
        ) : (
          <>
            {editing && onDelete && (
              <Button variant="destructive" size="sm" onClick={() => setConfirmingDelete(true)}>
                Delete agent
              </Button>
            )}
            {!editing && onCreateWithClaude && (
              <Button
                size="sm"
                className="h-8"
                onClick={() => onCreateWithClaude(form.workspaceId)}
              >
                <ClaudeTile size={16} />
                Create with Claude
              </Button>
            )}
            <span className="ml-auto min-w-0 truncate text-2xs text-ink-4">
              {form.name.trim() ? problem : null}
            </span>
            <Button size="sm" className="h-8" onClick={onCancel}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              kbd="⌘↵"
              className="h-8"
              disabled={Boolean(problem) || saving}
              onClick={save}
            >
              {editing ? "Save" : "Create agent"}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

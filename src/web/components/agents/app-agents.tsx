import { useEffect, useRef, useState } from "react";
import type { AgentDraft, SavedAgent } from "@native/db/types";
import { NEX_MCP_SERVER } from "@native/nex-mcp/server-name";
import { AgentDialog, type AgentDialogOptions } from "@/components/agents/agent-dialog";
import { Overlay } from "@/components/primitives/overlay";
import { useAgentModels } from "@/hooks/use-agent-models";
import {
  emptyForm,
  formFields,
  formFromAgent,
  formFromDraft,
  formSchedules,
  type AgentForm,
} from "@/lib/agent-form";
import { ipcErrorMessage } from "@/lib/ipc-error";
import { URGENT_TOAST_MS, notify, notifyCompact } from "@/lib/notify";
import { sessionPlace } from "@/lib/session-place";
import { workspaceMark } from "@/lib/workspace-mark";
import { useAgentDialogStore } from "@/stores/agent-dialog.store";
import { useNewTaskStore } from "@/stores/new-task.store";
import { usePreferencesStore } from "@/stores/preferences.store";
import { useSavedAgentsStore } from "@/stores/saved-agents.store";
import { useWorkspaceStore } from "@/stores/workspace.store";

const CONNECTOR_PROBES = 3;

const draftKeys = new WeakMap<AgentDraft, string>();
let draftCount = 0;

function draftKey(draft: AgentDraft | null): string {
  if (!draft) return "new";
  const key = draftKeys.get(draft) ?? `draft-${(draftCount += 1)}`;
  draftKeys.set(draft, key);
  return key;
}

async function connectorNames(): Promise<string[]> {
  const states = await window.api.agentStates().catch(() => ({}));
  const probes = Object.keys(states)
    .slice(0, CONNECTOR_PROBES)
    .map((sessionId) => window.api.mcpStatus(sessionId).catch(() => []));
  const names = (await Promise.all(probes)).flat().map((server) => server.name);
  return [...new Set(names)].filter((name) => name !== NEX_MCP_SERVER).toSorted();
}

function useDialogOptions(keepWorkspace: string | null): AgentDialogOptions | null {
  const workspaces = useWorkspaceStore((s) => s.workspaces);
  const projects = useWorkspaceStore((s) => s.projects);
  const prefs = usePreferencesStore((s) => s.prefs);
  const models = useAgentModels();
  const [accounts, setAccounts] = useState<AgentDialogOptions["accounts"] | null>(null);
  const [connectors, setConnectors] = useState<readonly string[]>([]);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([window.api.getAgents(), window.api.getAgentAccounts()])
      .then(([agents, all]) => {
        const cli = agents[0]?.id;
        if (cancelled) return;
        setAccounts(
          all
            .filter((account) => account.agentId === cli)
            .map((account) => ({ id: account.id, name: account.name })),
        );
      })
      .catch(() => !cancelled && setAccounts([]));
    void connectorNames().then((names) => !cancelled && setConnectors(names));
    return () => {
      cancelled = true;
    };
  }, []);

  if (!accounts) return null;
  return {
    accounts,
    connectors,
    workspaces: workspaces
      .filter((workspace) => !workspace.archived || workspace.id === keepWorkspace)
      .map(workspaceMark),
    projects: projects.map((project) => ({
      id: project.id,
      name: project.name,
      workspaceId: project.workspaceId,
    })),
    models,
    defaults: { model: prefs.model, effort: prefs.effort, mode: prefs.permissions },
  };
}

function currentWorkspaceId(): string {
  const { activeTaskId, sessions, workspaces, personalWorkspace, projects, generalProjects } =
    useWorkspaceStore.getState();
  const session = sessions.find((item) => item.id === activeTaskId);
  const place =
    session && sessionPlace(session, { workspaces, personalWorkspace, projects, generalProjects });
  if (place && !place.workspace.archived && place.workspace.kind !== "personal") {
    return place.workspace.id;
  }
  return workspaces.find((workspace) => !workspace.archived)?.id ?? "";
}

function useChatDraft(sessionId: string | null, onFail: () => void) {
  const [draft, setDraft] = useState<AgentDraft | null>(null);
  useEffect(() => {
    if (!sessionId) return;
    let cancelled = false;
    window.api
      .draftAgentFromChat(sessionId)
      .then((next) => !cancelled && setDraft(next))
      .catch((error: unknown) => {
        if (cancelled) return;
        notifyCompact({ tone: "red", title: `Couldn’t read the chat: ${ipcErrorMessage(error)}` });
        onFail();
      });
    return () => {
      cancelled = true;
    };
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);
  return draft;
}

function failed(title: string, error: unknown) {
  const message = ipcErrorMessage(error);
  notify(
    {
      tone: "red",
      status: "Failed",
      title,
      code: message,
      actions: [
        {
          label: "Copy error",
          kind: "ghost",
          onClick: () => void navigator.clipboard.writeText(message),
        },
      ],
    },
    { duration: URGENT_TOAST_MS },
  );
}

function AgentDialogLoader() {
  const agentId = useAgentDialogStore((s) => s.agentId);
  const draft = useAgentDialogStore((s) => s.draft);
  const sourceSessionId = useAgentDialogStore((s) => s.sourceSessionId);
  const hide = useAgentDialogStore((s) => s.hide);
  const backTo = useAgentDialogStore((s) => s.backTo);
  const agent = useSavedAgentsStore((s) => s.agents.find((item) => item.id === agentId));
  const schedules = useSavedAgentsStore((s) => s.schedules);
  const create = useSavedAgentsStore((s) => s.create);
  const update = useSavedAgentsStore((s) => s.update);
  const remove = useSavedAgentsStore((s) => s.remove);
  const saveSchedules = useSavedAgentsStore((s) => s.saveSchedules);
  const openTask = useWorkspaceStore((s) => s.openTask);
  const options = useDialogOptions(agent?.workspaceId ?? null);
  const chatDraft = useChatDraft(sourceSessionId, hide);
  const [saving, setSaving] = useState(false);
  const [now] = useState(() => new Date());
  const created = useRef<SavedAgent | null>(null);

  useEffect(() => {
    if (agentId && !agent) hide();
  }, [agentId, agent, hide]);

  const initial: AgentForm | null = agent
    ? formFromAgent(agent, schedules)
    : sourceSessionId
      ? chatDraft && formFromDraft(chatDraft, currentWorkspaceId())
      : draft
        ? formFromDraft(draft, currentWorkspaceId())
        : emptyForm(currentWorkspaceId());
  if (!options || !initial || (agentId && !agent)) return null;

  const save = async (form: AgentForm) => {
    setSaving(true);
    try {
      const fields = formFields(form);
      const existing = agent ?? created.current;
      const saved = existing
        ? await update(existing.id, fields)
        : await create({ workspaceId: form.workspaceId, ...fields });
      if (!agent) created.current = saved;
      await saveSchedules(saved.id, formSchedules(form));
      hide();
      notifyCompact({
        tone: "green",
        title: agent ? `Saved ${saved.name}` : `Created ${saved.name}`,
      });
    } catch (error) {
      failed("Couldn’t save the agent", error);
    } finally {
      setSaving(false);
    }
  };

  const deleteAgent = async () => {
    if (!agent) return;
    try {
      await remove(agent.id);
      hide();
      notifyCompact({ tone: "neutral", title: `Deleted ${agent.name}` });
    } catch (error) {
      failed("Couldn’t delete the agent", error);
    }
  };

  const createWithClaude = async (workspaceId: string) => {
    try {
      const session = await window.api.startAgentInterview(workspaceId);
      hide();
      openTask(session.id);
    } catch (error) {
      failed("Couldn’t start the chat", error);
    }
  };

  const runNow = async (scheduleId: string) => {
    try {
      const session = await window.api.runScheduleNow(scheduleId);
      if (!session) return;
      notifyCompact({
        tone: "green",
        title: `Started ${agent?.name ?? "the agent"}`,
        action: "Open",
        onAction: () => {
          hide();
          openTask(session.id);
        },
      });
    } catch (error) {
      failed("Couldn’t start the run", error);
    }
  };

  return (
    <Overlay offset={120} fullWindow onClose={hide}>
      <AgentDialog
        key={agent?.id ?? sourceSessionId ?? draftKey(draft)}
        editing={Boolean(agent)}
        initial={initial}
        options={options}
        saving={saving}
        now={now}
        onSave={(form) => void save(form)}
        onCancel={hide}
        onBack={
          backTo
            ? () => {
                hide();
                useNewTaskStore.getState().show(undefined, { mode: backTo });
              }
            : undefined
        }
        onDelete={agent ? () => void deleteAgent() : undefined}
        onCreateWithClaude={agent ? undefined : (workspaceId) => void createWithClaude(workspaceId)}
        onRunNow={(scheduleId) => void runNow(scheduleId)}
      />
    </Overlay>
  );
}

export function AppAgents() {
  const open = useAgentDialogStore((s) => s.open);
  const show = useAgentDialogStore((s) => s.show);

  useEffect(() => window.api.onAgentDraft((draft) => show(draft)), [show]);

  return open ? <AgentDialogLoader /> : null;
}
